import supertest from 'supertest'

import { serverConfig } from '../../../config'
import { GoalStatus, MilestoneStatus } from '../../../prisma/generated/prisma/enums'
import App from '../../app'
import { recoveryGoalsConfig } from '../../config/recoveryGoals'
import * as RecoveryGoalModel from '../../models/recoveryGoalModel'
import * as goals from '../../services/recoveryGoalService'
import Prisma from '../../utils/prismaClient'

const SIGNUP_URL = `/api/${serverConfig.apiVersion}/auth/signup`
const ROUNDS = 8
const RACE_WINDOW_MS = 300

let userCounter = 0

const setupUser = async () => {
    userCounter++
    const email = `goals${userCounter}@test.com`
    await supertest(App)
        .post(SIGNUP_URL)
        .send({
            firstName: 'Goal',
            lastName: 'Tester',
            email,
            password: 'Password123!',
            acceptTerms: true,
            termsVersion: 'test',
            privacyVersion: 'test'
        })
    const { id } = await Prisma.user.findUniqueOrThrow({ where: { email } })

    return id
}

const createGoal = (userId: string) =>
    goals.createGoal(userId, { title: 'Walk again', category: 'PHYSICAL' } as never)

const addMilestone = (goalId: string, userId: string) =>
    goals.createMilestones(goalId, userId, { milestones: [{ title: 'Step' }] })

const goalWithMilestone = async () => {
    const userId = await setupUser()
    const goal = await createGoal(userId)
    const [milestone] = await addMilestone(goal.id, userId)

    return { userId, goalId: goal.id, milestoneId: milestone.id }
}

describe('Goal writes under parallel requests', () => {
    it('gives parallel milestones their own order and one active', async () => {
        for (let round = 0; round < ROUNDS; round++) {
            const userId = await setupUser()
            const { id: goalId } = await createGoal(userId)

            await Promise.all([
                addMilestone(goalId, userId),
                addMilestone(goalId, userId),
                addMilestone(goalId, userId)
            ])

            const milestones = await Prisma.milestone.findMany({ where: { goalId } })
            expect(new Set(milestones.map(({ order }) => order)).size).toBe(3)
            expect(milestones.filter(({ status }) => status === MilestoneStatus.ACTIVE))
                .toHaveLength(1)
        }
    })

    // Starts the completion right before the other request writes, after it
    // has already checked the status
    const completeBeforeWrite = (
        write: 'lockNonCompletedMilestones' | 'deleteMilestone',
        complete: () => Promise<void>
    ) => {
        const original = RecoveryGoalModel[write] as
            (id: string, client?: never) => Promise<void>
        const completion: Array<Promise<PromiseSettledResult<void>[]>> = []
        jest.spyOn(RecoveryGoalModel, write).mockImplementation(async (id: string, client?: unknown) => {
            completion.push(Promise.allSettled([complete()]))
            await new Promise((resolve) => setTimeout(resolve, RACE_WINDOW_MS))
            await original(id, client as never)
        })

        return () => completion[0]
    }

    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('never abandons a goal that was just finished', async () => {
        const { userId, goalId, milestoneId } = await goalWithMilestone()
        const completion = completeBeforeWrite(
            'lockNonCompletedMilestones',
            () => goals.completeMilestone(milestoneId, goalId, userId)
        )

        await goals.updateGoal(goalId, userId, { status: GoalStatus.ABANDONED })

        const [completed] = await completion()
        const goal = await Prisma.recoveryGoal.findUniqueOrThrow({ where: { id: goalId } })
        expect(completed.status).toBe('rejected')
        expect(goal.status).toBe(GoalStatus.ABANDONED)
        expect(goal.completedAt).toBeNull()
    })

    it('does not delete a milestone while it is being completed', async () => {
        const { userId, goalId, milestoneId } = await goalWithMilestone()
        const completion = completeBeforeWrite(
            'deleteMilestone',
            () => goals.completeMilestone(milestoneId, goalId, userId)
        )

        await goals.deleteMilestone(milestoneId, userId)

        const [completed] = await completion()
        expect(completed.status).toBe('rejected')
    })

    it('leaves milestones untouched when the goal update fails', async () => {
        const { userId, goalId, milestoneId } = await goalWithMilestone()
        jest.spyOn(RecoveryGoalModel, 'updateGoal')
            .mockRejectedValue(new Error('write failed'))

        await expect(
            goals.updateGoal(goalId, userId, { status: GoalStatus.ABANDONED })
        ).rejects.toThrow('write failed')

        const milestone = await Prisma.milestone.findUniqueOrThrow({ where: { id: milestoneId } })
        expect(milestone.status).toBe(MilestoneStatus.ACTIVE)
    })

    it('keeps the active goal limit', async () => {
        const userId = await setupUser()

        await Promise.allSettled(Array.from(
            { length: recoveryGoalsConfig.maxActiveGoals + 3 },
            () => createGoal(userId)
        ))

        await expect(Prisma.recoveryGoal.count())
            .resolves.toBe(recoveryGoalsConfig.maxActiveGoals)
    })
})
