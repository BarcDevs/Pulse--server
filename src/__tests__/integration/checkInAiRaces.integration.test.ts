import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { dayInMs, minuteInMs } from '../../constants/time'
import * as aiInsightModel from '../../models/aiInsightModel'
import { generateInsight } from '../../services/aiInsightGeneratorService'
import { drainJobs } from '../../services/checkInAiWorkerService'
import * as checkInService from '../../services/checkInService'
import Prisma from '../../utils/prismaClient'

jest.mock('../../services/aiInsightGeneratorService')
jest.mock('../../services/recommendationsService')
jest.mock('../../services/feedback/interventionOrchestrator')

const SIGNUP_URL = `/api/${serverConfig.apiVersion}/auth/signup`
const PARALLEL_REQUESTS = 20
const ROUNDS = 50
const ROUNDS_TIMEOUT_MS = 8 * minuteInMs

// How long a paused old write waits for the edit to overtake it. Once the write
// holds the job row the edit cannot, so the wait simply runs out
const OVERTAKE_WAIT_MS = 500
const MAX_AI_DELAY_MS = 8
const STALL_LIMIT_MS = 4000
// Long enough for a newer job to be claimed and finished while an old write waits
const SPREAD_MS = 100

const GOOD_DAY = { moodScore: 9, painLevel: 1 }
const ORDINARY_DAY = { moodScore: 5, painLevel: 5 }

const testUser = {
    firstName: 'Race',
    lastName: 'Tester',
    email: 'race@test.com',
    password: 'Password123!'
}

const sleep = (ms: number) => new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
})

const createUser = async (): Promise<string> => {
    await supertest(App).post(SIGNUP_URL).send(testUser)
    const { id } = await Prisma.user.findUniqueOrThrow({
        where: { email: testUser.email }
    })

    return id
}

// With five days in a row a good day gets a second insight, MOTIVATIONAL, that an
// ordinary day does not, so an edit changes which types belong to the check-in
const EARLIER_DAYS = 4

const addEarlierDays = async () => {
    const { profileId, checkInDate } = await Prisma.dailyCheckIn
        .findFirstOrThrow()

    await Prisma.dailyCheckIn.createMany({
        data: Array.from({ length: EARLIER_DAYS }, (_, index) => ({
            profileId,
            ...ORDINARY_DAY,
            activities: [],
            checkInDate: new Date(
                checkInDate.getTime() - (index + 1) * dayInMs
            )
        }))
    })
}

const readInsights = () => Prisma.aIInsight.findMany({
    orderBy: { type: 'asc' }
})

describe('Check-in AI races (integration)', () => {
    // Each insight carries the version of the check-in it was generated from
    beforeEach(() => {
        jest.mocked(generateInsight).mockImplementation(async ({ checkIns }) => {
            await sleep(Math.random() * MAX_AI_DELAY_MS)

            return {
                title: 'title',
                content: checkIns[0].activities.join()
            }
        })
    })

    afterEach(() => {
        jest.restoreAllMocks()
    })

    describe('an old job against an edit', () => {
        const saveFirstVersion = async (
            userId: string,
            day: typeof GOOD_DAY
        ) => {
            await checkInService.createCheckIn({
                userId,
                ...day,
                activities: ['v1']
            })
            await addEarlierDays()
        }

        const editAndRunNewJob = async (
            userId: string,
            day: typeof GOOD_DAY
        ) => {
            await checkInService.updateCheckIn({
                userId,
                ...day,
                activities: ['v2']
            })
            await drainJobs()
        }

        it('does not overwrite the new insights when the edit lands before its write', async () => {
            const userId = await createUser()
            await saveFirstVersion(userId, GOOD_DAY)
            let edit: Promise<void> | undefined
            const write = aiInsightModel.createInsight
            jest.spyOn(aiInsightModel, 'createInsight')
                .mockImplementation(async (...args) => {
                    if (!edit) {
                        edit = editAndRunNewJob(userId, ORDINARY_DAY)
                        await Promise.race([edit, sleep(OVERTAKE_WAIT_MS)])
                    }

                    return write(...args)
                })

            await drainJobs()
            await edit

            const insights = await readInsights()
            expect(insights.length).toBeGreaterThan(0)
            expect(insights.map(({ content }) => content))
                .toEqual(insights.map(() => 'v2'))
        })

        it('does not delete the new insights when the edit lands before its cleanup', async () => {
            const userId = await createUser()
            await saveFirstVersion(userId, ORDINARY_DAY)
            let edit: Promise<void> | undefined
            const cleanUp = aiInsightModel.deleteInsightsExceptTypes
            jest.spyOn(aiInsightModel, 'deleteInsightsExceptTypes')
                .mockImplementation(async (...args) => {
                    if (!edit) {
                        edit = editAndRunNewJob(userId, GOOD_DAY)
                        await Promise.race([edit, sleep(OVERTAKE_WAIT_MS)])
                    }

                    return cleanUp(...args)
                })

            await drainJobs()
            await edit

            const insights = await readInsights()
            expect(insights.map(({ type }) => type)).toContain('MOTIVATIONAL')
            expect(insights.map(({ content }) => content))
                .toEqual(insights.map(() => 'v2'))
        })

        it('leaves only insights of the last saved version after parallel edits and workers', async () => {
            const userId = await createUser()
            await saveFirstVersion(userId, GOOD_DAY)
            const violations: string[] = []
            const write = aiInsightModel.createInsight
            const cleanUp = aiInsightModel.deleteInsightsExceptTypes
            // One write per round stalls, long enough for a newer job to overtake it
            let editing = false
            let stalled = false
            const newerJobFinished = async (deadline: number) => {
                while (Date.now() < deadline) {
                    const { status } = await Prisma.checkInAiJob
                        .findFirstOrThrow()

                    if (!editing && status === 'DONE') return
                    await sleep(MAX_AI_DELAY_MS)
                }
            }
            const stallOnce = async () => {
                if (stalled) return
                stalled = true
                await Promise.race([
                    newerJobFinished(Date.now() + STALL_LIMIT_MS),
                    sleep(STALL_LIMIT_MS)
                ])
            }
            jest.spyOn(aiInsightModel, 'createInsight')
                .mockImplementation(async (...args) => {
                    await stallOnce()

                    return write(...args)
                })
            jest.spyOn(aiInsightModel, 'deleteInsightsExceptTypes')
                .mockImplementation(async (...args) => {
                    await stallOnce()

                    return cleanUp(...args)
                })

            for (let round = 0; round < ROUNDS; round += 1) {
                stalled = false
                editing = true
                const edits = Promise.all(Array.from(
                    { length: PARALLEL_REQUESTS / 2 },
                    async (_, index) => {
                        await sleep(Math.random() * SPREAD_MS)
                        await checkInService.updateCheckIn({
                            userId,
                            ...((round + index) % 2 ? GOOD_DAY : ORDINARY_DAY),
                            activities: [`${round}-${index}`]
                        })
                    }
                )).finally(() => {
                    editing = false
                })
                // Like the real worker, these keep polling while the edits land
                const workers = Array.from(
                    { length: PARALLEL_REQUESTS / 2 },
                    async () => {
                        while (editing) {
                            await drainJobs()
                            await sleep(MAX_AI_DELAY_MS)
                        }
                        // The last edit's job must be able to overtake older writes
                        await drainJobs()
                    }
                )
                await Promise.all([edits, ...workers])
                await drainJobs()

                const { activities, moodScore } = await Prisma.dailyCheckIn
                    .findFirstOrThrow({ orderBy: { checkInDate: 'desc' } })
                const { status } = await Prisma.checkInAiJob.findFirstOrThrow()
                const contents = (await readInsights())
                    .map(({ content }) => content)
                const expectedCount = moodScore === GOOD_DAY.moodScore ? 2 : 1

                if (
                    status !== 'DONE'
                    || contents.length !== expectedCount
                    || contents.some((content) => content !== activities.join())
                )
                    violations.push(`${status} ${activities.join()}: ${contents.join()}`)
            }

            expect(violations).toEqual([])
        }, ROUNDS_TIMEOUT_MS)
    })
})
