import supertest from 'supertest'

import { serverConfig } from '../../../config'
import type { Prisma as PrismaTypes } from '../../../prisma/generated/prisma/client'
import App from '../../app'
import { CHECK_IN_AI_JOB_STALE_MS } from '../../constants/checkInAiJob'
import { dayInMs, minuteInMs } from '../../constants/time'
import * as aiInsightModel from '../../models/aiInsightModel'
import * as jobModel from '../../models/checkInAiJobModel'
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
    password: 'Password123!',
    acceptTerms: true,
    termsVersion: 'test',
    privacyVersion: 'test'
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
            // With the job row locked, edits queue behind this write instead
            const isBlockingAnEdit = async (
                db: PrismaTypes.TransactionClient
            ) => {
                const [{ count }] = await db.$queryRaw<{ count: number }[]>`
                    SELECT count(*)::int AS "count"
                    FROM pg_stat_activity
                    WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
                `

                return count > 0
            }
            const newerJobFinished = async (
                deadline: number,
                db?: PrismaTypes.TransactionClient
            ) => {
                while (Date.now() < deadline) {
                    if (db && await isBlockingAnEdit(db)) return

                    const { status } = await Prisma.checkInAiJob
                        .findFirstOrThrow()

                    if (!editing && status === 'DONE') return
                    await sleep(MAX_AI_DELAY_MS)
                }
            }
            const stallOnce = async (db?: PrismaTypes.TransactionClient) => {
                if (stalled) return
                stalled = true
                await newerJobFinished(Date.now() + STALL_LIMIT_MS, db)
            }
            jest.spyOn(aiInsightModel, 'createInsight')
                .mockImplementation(async (...args) => {
                    await stallOnce(args[1])

                    return write(...args)
                })
            jest.spyOn(aiInsightModel, 'deleteInsightsExceptTypes')
                .mockImplementation(async (...args) => {
                    await stallOnce(args[2])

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

    describe('saving a check-in together with its job', () => {
        const failAfterEnqueue = () => {
            const enqueue = jobModel.enqueueJob
            jest.spyOn(jobModel, 'enqueueJob')
                .mockImplementation(async (...args) => {
                    await enqueue(...args)
                    throw new Error('enqueue failed')
                })
        }

        const failBeforeEnqueue = () => {
            jest.spyOn(jobModel, 'enqueueJob')
                .mockRejectedValue(new Error('enqueue failed'))
        }

        const paths = {
            'POST on a day that has a check-in': checkInService.createCheckIn,
            PATCH: checkInService.updateCheckIn
        }

        it('saves no check-in when its job cannot be saved', async () => {
            const userId = await createUser()
            failBeforeEnqueue()

            await expect(checkInService.createCheckIn({
                userId,
                ...GOOD_DAY,
                activities: ['v1']
            })).rejects.toThrow('enqueue failed')

            expect(await Prisma.dailyCheckIn.count()).toBe(0)
        })

        it.each(Object.entries(paths))(
            '%s: keeps the old version when its job cannot be saved',
            async (_name, edit) => {
                const userId = await createUser()
                await checkInService.createCheckIn({
                    userId,
                    ...GOOD_DAY,
                    activities: ['v1']
                })
                await drainJobs()
                failBeforeEnqueue()

                await expect(edit({
                    userId,
                    ...ORDINARY_DAY,
                    activities: ['v2']
                })).rejects.toThrow('enqueue failed')

                const { activities } = await Prisma.dailyCheckIn.findFirstOrThrow()
                expect(activities).toEqual(['v1'])
            }
        )

        it.each(Object.entries(paths))(
            '%s: rolls the job back with the check-in',
            async (_name, edit) => {
                const userId = await createUser()
                await checkInService.createCheckIn({
                    userId,
                    ...GOOD_DAY,
                    activities: ['v1']
                })
                await drainJobs()
                failAfterEnqueue()

                await expect(edit({
                    userId,
                    ...ORDINARY_DAY,
                    activities: ['v2']
                })).rejects.toThrow('enqueue failed')

                const { status } = await Prisma.checkInAiJob.findFirstOrThrow()
                expect(status).toBe('DONE')
            }
        )

        it('creates one check-in and one job from parallel first submissions', async () => {
            const userId = await createUser()
            const violations: string[] = []

            for (let round = 0; round < ROUNDS; round += 1) {
                await Prisma.dailyCheckIn.deleteMany()

                const results = await Promise.allSettled(Array.from(
                    { length: PARALLEL_REQUESTS },
                    (_, index) => checkInService.createCheckIn({
                        userId,
                        ...GOOD_DAY,
                        activities: [`${round}-${index}`]
                    })
                ))
                const saved = results
                    .filter((result) => result.status === 'fulfilled')
                const created = saved
                    .filter(({ value }) => value.created)
                const checkIns = await Prisma.dailyCheckIn.count()
                const jobs = await Prisma.checkInAiJob.findMany()

                if (
                    saved.length !== PARALLEL_REQUESTS
                    || created.length !== 1
                    || checkIns !== 1
                    || jobs.length !== 1
                    || jobs[0].status !== 'PENDING'
                )
                    violations.push(
                        `saved ${saved.length}, created ${created.length}, `
                        + `check-ins ${checkIns}, jobs ${jobs.length}`
                    )
            }

            expect(violations).toEqual([])
        }, ROUNDS_TIMEOUT_MS)

        it('hands out the job of a saved check-in at once', async () => {
            const userId = await createUser()
            await checkInService.createCheckIn({ userId, ...GOOD_DAY })

            expect(await jobModel.claimNextJob(CHECK_IN_AI_JOB_STALE_MS))
                .not.toBeNull()
        })
    })
})
