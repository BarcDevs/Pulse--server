import { GoalStatus, MilestoneStatus } from '../../prisma/generated/prisma/enums'
import { recoveryGoalsConfig } from '../config/recoveryGoals'
import { errorFactory } from '../errors/factory/ErrorFactory'
import { calculateCurrentStreak } from '../lib/aiInsight/decision/streakCalculator'
import { createOnce } from '../lib/idempotency'
import { getUserTimezone } from '../models/authModel'
import * as RecoveryGoalModel from '../models/recoveryGoalModel'
import {
    activateFirstLockedMilestone,
    getProfileIdForUser
} from '../models/recoveryGoalModel'
import type { IdempotencyClaim } from '../types/data/IdempotencyType'
import type {
    MilestoneType,
    NewRecoveryGoalType,
    RecoveryGoalType,
    RecoveryGoalWithProgress,
    StatsFilter,
    StatsResponse,
    UpdateMilestoneType,
    UpdateRecoveryGoalType
} from '../types/data/RecoveryGoalType'
import { withGoalsLock } from '../utils/goalsLock'

const computeProgress = (
    completedCount: number,
    totalCount: number
): number => {
    if (totalCount === 0) return 0
    return completedCount / totalCount
}

const ALLOWED_TRANSITIONS: Record<GoalStatus, GoalStatus[]> = {
    [GoalStatus.ACTIVE]: [
        GoalStatus.PAUSED,
        GoalStatus.ABANDONED,
        GoalStatus.COMPLETED
    ],
    [GoalStatus.PAUSED]: [
        GoalStatus.ACTIVE,
        GoalStatus.ABANDONED
    ],
    [GoalStatus.COMPLETED]: [],
    [GoalStatus.ABANDONED]: [GoalStatus.ACTIVE]
}

const assertGoalActive = (
    goal: RecoveryGoalType
): void => {
    if (goal.status !== GoalStatus.ACTIVE)
        throw errorFactory.generic
            .conflict(
                'Cannot modify milestones on non-active goals'
            )
}

const assertAllMilestonesCompleted = (
    milestones: MilestoneType[]
): void => {
    if (milestones.length === 0)
        throw errorFactory.generic.conflict(
            'Cannot complete goal without milestones'
        )
    const allCompleted = milestones.every(
        m => m.status === MilestoneStatus.COMPLETED
    )
    if (!allCompleted)
        throw errorFactory.generic.conflict(
            'Cannot complete goal with incomplete milestones'
        )
}

export const createGoal = async (
    userId: string,
    data: NewRecoveryGoalType,
    claim?: IdempotencyClaim
): Promise<RecoveryGoalWithProgress> => {
    if (!userId) throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(userId)

    return withGoalsLock(profileId, async (tx) => {
        const create = async (): Promise<RecoveryGoalWithProgress> => {
            const allGoals = await RecoveryGoalModel
                .getGoalsByProfileId(
                    profileId,
                    undefined,
                    tx
                )
            const activeGoals = allGoals.filter(
                (g) =>
                    g.status !== GoalStatus.COMPLETED
                    && g.status !== GoalStatus.ABANDONED
            )

            if (activeGoals.length >= recoveryGoalsConfig.maxActiveGoals) {
                throw errorFactory.generic
                    .conflict(
                        `Cannot create more than ${recoveryGoalsConfig.maxActiveGoals} active goals. Complete or abandon some goals to create new ones.`
                    )
            }

            if (data.isPrimary) {
                await RecoveryGoalModel.setPrimaryGoal(
                    profileId,
                    '',
                    tx
                )
            }

            const goal = await RecoveryGoalModel.createGoal({
                profileId,
                title: data.title,
                description: data.description || null,
                category: data.category as string,
                isPrimary: data.isPrimary || false,
                targetDate: data.targetDate
                    ? new Date(data.targetDate)
                    : undefined
            }, tx)

            if (data.isPrimary) {
                await RecoveryGoalModel.setPrimaryGoal(
                    profileId,
                    goal.id,
                    tx
                )
            }

            return {
                ...goal,
                progress: 0,
                milestonesCount: 0
            }
        }

        if (!claim) return create()

        const { resource } = await createOnce(claim, tx, {
            create,
            idOf: ({ id }) => id,
            load: async (id) => {
                const goal = await RecoveryGoalModel
                    .getGoalById(id, profileId, tx)

                return goal && {
                    ...goal,
                    progress: 0,
                    milestonesCount: 0
                }
            }
        })

        return resource
    })
}

export const getGoal = async (
    id: string,
    userId: string
): Promise<{
    goal: RecoveryGoalWithProgress
    milestones: MilestoneType[]
}> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    const goal = await RecoveryGoalModel
        .getGoalById(id, profileId)
    if (!goal)
        throw errorFactory.generic.notFound('Goal')

    const milestones = await RecoveryGoalModel
        .getMilestonesByGoalId(id)

    const completedCount = milestones.filter(
        m => m.status
            === MilestoneStatus.COMPLETED
    ).length
    const progress = computeProgress(
        completedCount,
        milestones.length
    )

    return {
        goal: {
            ...goal,
            progress,
            milestonesCount: milestones.length
        },
        milestones
    }
}

export const getUserGoals = async (
    userId: string,
    status?: GoalStatus
): Promise<RecoveryGoalWithProgress[]> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    const goals = await RecoveryGoalModel
        .getGoalsByProfileId(profileId, status)

    return await Promise.all(
        goals.map(async goal => {
            const count = await RecoveryGoalModel
                .countMilestonesByGoalId(
                    goal.id
                )
            if (count === 0)
                return {
                    ...goal,
                    progress: 0,
                    milestonesCount: 0
                }

            const milestones = await (
                RecoveryGoalModel
                    .getMilestonesByGoalId(
                        goal.id
                    )
            )
            const completedCount = milestones
                .filter(
                    m => m.status
                        === MilestoneStatus.COMPLETED
                ).length
            const progress = computeProgress(
                completedCount,
                count
            )

            return {
                ...goal,
                progress,
                milestonesCount: count
            }
        })
    )
}

export const updateGoal = async (
    id: string,
    userId: string,
    data: UpdateRecoveryGoalType
): Promise<RecoveryGoalWithProgress> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const goal = await RecoveryGoalModel
            .getGoalById(id, profileId, tx)
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        const isChangingStatus = (
            data.status !== undefined
            && data.status !== goal.status
        )

        const hasDetailUpdates = (
            data.title !== undefined
            || data.description !== undefined
            || data.targetDate !== undefined
        )
        const isNonEditableStatus = (
            goal.status === GoalStatus.COMPLETED
            || goal.status === GoalStatus.PAUSED
            || goal.status === GoalStatus.ABANDONED
        )
        if (isNonEditableStatus && hasDetailUpdates)
            throw errorFactory.generic.conflict(
                `Cannot update goal details on `
                + `${goal.status.toLowerCase()} `
                + 'goals'
            )

        const updateData: {
            title?: string
            description?: string | null
            status?: GoalStatus
            targetDate?: Date | null
            isPrimary?: boolean
            pausedAt?: Date | null
            completedAt?: Date | null
            abandonedAt?: Date | null
        } = {}

        if (data.title !== undefined)
            updateData.title = data.title
        if (data.description !== undefined)
            updateData.description = data.description
        if (data.targetDate !== undefined)
            updateData.targetDate = data.targetDate
                ? new Date(data.targetDate)
                : null

        if (isChangingStatus) {
            const allowed = ALLOWED_TRANSITIONS[goal.status]
            if (!allowed.includes(data.status!))
                throw errorFactory.generic.conflict(
                    `Cannot transition goal from `
                    + `${goal.status} to ${data.status}`
                )

            updateData.status = data.status

            if (data.status === GoalStatus.PAUSED) {
                updateData.pausedAt = new Date()
            } else if (data.status === GoalStatus.ABANDONED) {
                updateData.abandonedAt = new Date()
                updateData.pausedAt = null
                await RecoveryGoalModel
                    .lockNonCompletedMilestones(id, tx)
            } else if (data.status === GoalStatus.COMPLETED) {
                const milestones = await RecoveryGoalModel
                    .getMilestonesByGoalId(id, tx)
                assertAllMilestonesCompleted(milestones)
                updateData.completedAt = new Date()
            } else if (data.status === GoalStatus.ACTIVE) {
                if (goal.status === GoalStatus.ABANDONED) {
                    updateData.abandonedAt = null
                    await activateFirstLockedMilestone(id, tx)
                } else if (goal.status === GoalStatus.PAUSED) {
                    updateData.pausedAt = null
                }
            }
        }

        if (data.isPrimary === true) {
            await RecoveryGoalModel
                .setPrimaryGoal(profileId, id, tx)
        } else if (data.isPrimary === false) {
            updateData.isPrimary = false
        }

        const updated = await RecoveryGoalModel.updateGoal(
            id,
            updateData,
            tx
        )
        if (!updated)
            throw errorFactory.generic.notFound('Goal')

        const milestones = await (
            RecoveryGoalModel
                .getMilestonesByGoalId(id, tx)
        )
        const completedCount = milestones
            .filter(
                m => m.status
                    === MilestoneStatus.COMPLETED
            ).length
        const progress = computeProgress(
            completedCount,
            milestones.length
        )

        return {
            ...updated,
            progress,
            milestonesCount: milestones.length
        }
    })
}

export const deleteGoal = async (
    id: string,
    userId: string
): Promise<void> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const goal = await RecoveryGoalModel
            .getGoalById(id, profileId, tx)
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        await RecoveryGoalModel.deleteGoal(id, tx)
    })
}

export const createMilestones = async (
    goalId: string,
    userId: string,
    data: {
        milestones: Array<{
            title: string
            description?: string
        }>
    },
    claim?: IdempotencyClaim
): Promise<MilestoneType[]> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const create = async (): Promise<MilestoneType[]> => {
            const goal = await RecoveryGoalModel
                .getGoalById(goalId, profileId, tx)
            if (!goal)
                throw errorFactory.generic.notFound('Goal')

            assertGoalActive(goal)

            const created = await RecoveryGoalModel
                .createMilestonesInBatch(
                    {
                        goalId,
                        milestones: data.milestones
                    },
                    tx
                )

            return created.map(m => ({
                id: m.id,
                goalId: m.goalId,
                title: m.title,
                description: m.description,
                order: m.order,
                status: m.status,
                completedAt: m.completedAt,
                createdAt: m.createdAt,
                updatedAt: m.updatedAt
            }))
        }

        if (!claim) return create()

        // A keyed request adds one milestone, so its id stands for the result
        const { resource } = await createOnce(claim, tx, {
            create,
            idOf: ([{ id }]) => id,
            load: async (id) => {
                const found = await RecoveryGoalModel
                    .getMilestoneById(id, tx)
                if (!found || found.goalId !== goalId) return null

                const {
                    goal: _goal,
                    ...milestone
                } = found

                return [milestone]
            }
        })

        return resource
    })
}

export const updateMilestone = async (
    id: string,
    userId: string,
    data: UpdateMilestoneType
): Promise<MilestoneType> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const milestone = await (
            RecoveryGoalModel
                .getMilestoneById(id, tx)
        )
        if (!milestone)
            throw errorFactory.generic.notFound('Milestone')
        const profileMatch = (
            milestone.goal.profileId === profileId
        )
        if (!profileMatch)
            throw errorFactory.auth.unauthorized()

        const goal = await RecoveryGoalModel
            .getGoalById(
                milestone.goalId,
                profileId,
                tx
            )
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        assertGoalActive(goal)

        const isCompleted = (
            milestone.status
            === MilestoneStatus.COMPLETED
        )
        if (isCompleted)
            throw errorFactory.generic.conflict(
                'Cannot modify completed '
                + 'milestones'
            )

        const isLocked = (
            milestone.status === MilestoneStatus.LOCKED
        )
        if (isLocked)
            throw errorFactory.generic.conflict(
                'Cannot modify locked milestones'
            )

        const updated = await (
            RecoveryGoalModel
                .updateMilestone(id, {
                    title: data.title,
                    description: data.description,
                    order: data.order
                },
                    tx)
        )
        if (!updated)
            throw errorFactory.generic.notFound('Milestone')

        return updated
    })
}

export const completeMilestone = async (
    id: string,
    goalId: string,
    userId: string
): Promise<void> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const milestone = await (
            RecoveryGoalModel
                .getMilestoneById(id, tx)
        )
        if (!milestone)
            throw errorFactory.generic.notFound('Milestone')
        const profileMatch = (
            milestone.goal.profileId === profileId
        )
        if (!profileMatch)
            throw errorFactory.auth.unauthorized()

        const goal = await RecoveryGoalModel
            .getGoalById(goalId, profileId, tx)
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        assertGoalActive(goal)

        await RecoveryGoalModel
            .completeMilestoneAndAdvance(id, goalId, tx)
    })
}

export const deleteMilestone = async (
    id: string,
    userId: string
): Promise<void> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const milestone = await (
            RecoveryGoalModel
                .getMilestoneById(id, tx)
        )

        if (!milestone)
            throw errorFactory.generic.notFound('Milestone')
        const profileMatch = (
            milestone.goal.profileId === profileId
        )

        if (!profileMatch)
            throw errorFactory.auth.unauthorized()

        const goal = await RecoveryGoalModel
            .getGoalById(
                milestone.goalId,
                profileId,
                tx
            )
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        assertGoalActive(goal)

        const isCompleted = (
            milestone.status
            === MilestoneStatus.COMPLETED
        )
        if (isCompleted)
            throw errorFactory.generic.conflict(
                'Cannot delete completed '
                + 'milestones'
            )

        const isLocked = (
            milestone.status === MilestoneStatus.LOCKED
        )
        if (isLocked)
            throw errorFactory.generic.conflict(
                'Cannot delete locked '
                + 'milestones'
            )

        await RecoveryGoalModel.deleteMilestone(id, tx)
    })
}

export const completeGoal = async (
    id: string,
    userId: string
): Promise<RecoveryGoalWithProgress> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()
    const profileId = await getProfileIdForUser(
        userId
    )

    return withGoalsLock(profileId, async (tx) => {
        const goal = await RecoveryGoalModel
            .getGoalById(id, profileId, tx)
        if (!goal)
            throw errorFactory.generic.notFound('Goal')

        const isActive = (
            goal.status === GoalStatus.ACTIVE
        )
        if (!isActive)
            throw errorFactory.generic.conflict(
                'Goal is not active'
            )

        const milestones = await (
            RecoveryGoalModel
                .getMilestonesByGoalId(id, tx)
        )

        assertAllMilestonesCompleted(milestones)

        const updated = await (
            RecoveryGoalModel
                .updateGoal(id, {
                    status: GoalStatus.COMPLETED,
                    completedAt: new Date()
                },
                    tx)
        )
        if (!updated)
            throw errorFactory.generic.notFound('Goal')

        return {
            ...updated,
            progress: 1,
            milestonesCount: milestones.length
        }
    })
}

export const getStats = async (
    userId: string,
    filters?: StatsFilter
): Promise<StatsResponse> => {
    if (!userId)
        throw errorFactory.auth.unauthorized()

    const profileId = await getProfileIdForUser(
        userId
    )

    const [
        goalsStats,
        milestonesStats,
        completedDates,
        timezone
    ] = await Promise.all([
        RecoveryGoalModel.getGoalsStats(
            profileId,
            filters
        ),
        RecoveryGoalModel.getMilestonesStats(
            profileId,
            filters
        ),
        RecoveryGoalModel
            .getCompletedDatesForStreak(
                profileId,
                filters
            ),
        getUserTimezone(userId)
    ])

    const streak = calculateCurrentStreak(
        completedDates,
        timezone ?? undefined
    )

    const goalsCompletionRate = (
        goalsStats.totalCreated > 0
            ? Number(
                (
                    goalsStats.completed
                    / goalsStats.totalCreated
                ).toFixed(2)
            )
            : 0
    )

    const milestonesCompletionRate = (
        milestonesStats.totalCreated > 0
            ? Number(
                (
                    milestonesStats.completed
                    / milestonesStats.totalCreated
                ).toFixed(2)
            )
            : 0
    )

    return {
        goals: {
            ...goalsStats,
            completionRate: goalsCompletionRate,
            streak
        },
        milestones: {
            ...milestonesStats,
            completionRate: milestonesCompletionRate,
            streak
        }
    }
}
