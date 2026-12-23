import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import {
    type GoalCategory,
    GoalStatus,
    MilestoneStatus
} from '../../prisma/generated/prisma/enums'
import { recoveryGoalsConfig } from '../config/recoveryGoals'
import { errorFactory } from '../errors/factory/ErrorFactory'
import type {
    MilestoneType,
    RecoveryGoalType,
    StatsFilter
} from '../types/data/RecoveryGoalType'
import Prisma from '../utils/prismaClient'
import {
    convertGoalToDTO,
    convertMilestoneToDTO
} from '../utils/recoveryGoalDTOConverter'

import { findProfileContext } from './profileModel'

type Client = PrismaTypes.TransactionClient

export const getProfileIdForUser = async (
    userId: string
): Promise<string> => {
    const profile = await findProfileContext(userId)

    if (!profile)
        throw errorFactory.generic.notFound(
            `Profile not found for user ${userId}`
        )

    return profile.id
}

export const createGoal = async (
    data: {
        profileId: string
        title: string
        description?: string | null
        category: string
        isPrimary?: boolean
        targetDate?: Date
    },
    client: Client = Prisma
): Promise<RecoveryGoalType> => {
    const goal = await client.recoveryGoal.create({
        data: {
            profileId: data.profileId,
            title: data.title,
            description: data.description || null,
            category: data.category.toUpperCase() as GoalCategory,
            isPrimary: data.isPrimary || false,
            status: GoalStatus.ACTIVE,
            targetDate: data.targetDate || null
        }
    })
    return convertGoalToDTO(goal)
}

export const getGoalById = async (
    id: string,
    profileId: string,
    client: Client = Prisma
): Promise<RecoveryGoalType | null> => {
    const goal = await client.recoveryGoal.findFirst({
        where: {
            id,
            profileId
        }
    })
    return goal ? convertGoalToDTO(goal) : null
}

export const getGoalsByProfileId = async (
    profileId: string,
    status?: GoalStatus,
    client: Client = Prisma
): Promise<RecoveryGoalType[]> => {
    const goals = await client.recoveryGoal.findMany({
        where: {
            profileId,
            ...(status && { status })
        },
        orderBy: [
            { isPrimary: 'desc' },
            { createdAt: 'desc' }
        ]
    })
    return goals.map(convertGoalToDTO)
}

export const updateGoal = async (
    id: string,
    data: {
        title?: string
        description?: string | null
        status?: GoalStatus
        targetDate?: Date | null
        isPrimary?: boolean
        pausedAt?: Date | null
        completedAt?: Date | null
        abandonedAt?: Date | null
    },
    client: Client = Prisma
): Promise<RecoveryGoalType | null> => {
    const updateData: typeof data = { ...data }
    if (data.status) updateData.status = data.status.toUpperCase() as GoalStatus
    const goal = await client.recoveryGoal.update({
        where: { id },
        data: updateData
    })
    return goal ? convertGoalToDTO(goal) : null
}

export const deleteGoal = async (
    id: string,
    client: Client = Prisma
): Promise<void> => {
    await client.recoveryGoal.delete({
        where: { id }
    })
}

export const setPrimaryGoal = async (
    profileId: string,
    goalId: string,
    tx: Client
): Promise<void> => {
    await tx.recoveryGoal.updateMany({
        where: { profileId },
        data: { isPrimary: false }
    })

    await tx.recoveryGoal.updateMany({
        where: { id: goalId, profileId },
        data: { isPrimary: true }
    })
}

export const countMilestonesByGoalId = async (
    goalId: string,
    client: Client = Prisma
): Promise<number> =>
    client.milestone.count({
        where: { goalId }
    })

export const getMaxMilestoneOrder = async (
    goalId: string,
    client: Client = Prisma
): Promise<number | null> => {
    const result = await client.milestone.aggregate({
        where: { goalId },
        _max: { order: true }
    })
    return result._max.order
}

// Appends after the last milestone. The first one of an empty goal is active
export const createMilestonesInBatch = async (
    data: {
        goalId: string
        milestones: Array<{
            title: string
            description?: string | null
        }>
    },
    tx: Client
): Promise<MilestoneType[]> => {
    const existingCount = await countMilestonesByGoalId(
        data.goalId,
        tx
    )

    const totalCount = (
        existingCount + data.milestones.length
    )
    if (totalCount > recoveryGoalsConfig.maxMilestonesPerGoal)
        throw errorFactory.generic.conflict(
            `Maximum `
            + `${recoveryGoalsConfig.maxMilestonesPerGoal} `
            + 'milestones per goal'
        )

    const lastOrder = await getMaxMilestoneOrder(data.goalId, tx) ?? 0

    const milestones = await tx.milestone.createManyAndReturn({
        data: data.milestones.map((milestone, i) => ({
            goalId: data.goalId,
            title: milestone.title,
            description: milestone.description || null,
            order: lastOrder + i + 1,
            status:
                existingCount === 0 && i === 0
                    ? MilestoneStatus.ACTIVE
                    : MilestoneStatus.LOCKED
        }))
    })

    return milestones
        .sort((a, b) => a.order - b.order)
        .map(convertMilestoneToDTO)
}

export const getMilestoneById = async (
    id: string,
    client: Client = Prisma
): Promise<
    MilestoneType & {
    goal: RecoveryGoalType
} | null
> => {
    const milestone = await client.milestone.findUnique({
        where: { id },
        include: {
            goal: true
        }
    })

    if (!milestone) return null

    return {
        ...convertMilestoneToDTO(milestone),
        goal: convertGoalToDTO(milestone.goal)
    }
}

export const getMilestonesByGoalId = async (
    goalId: string,
    client: Client = Prisma
): Promise<MilestoneType[]> => {
    const milestones = await client.milestone.findMany({
        where: { goalId },
        orderBy: {
            order: 'asc'
        }
    })

    return milestones.map(convertMilestoneToDTO)
}

export const completeMilestoneAndAdvance = async (
    milestoneId: string,
    goalId: string,
    tx: Client
): Promise<void> => {
    const milestone = await tx.milestone.findUnique({
        where: { id: milestoneId }
    })

    if (!milestone)
        throw errorFactory.generic.notFound('Milestone')

    const isCompleted = (
        milestone.status
        === MilestoneStatus.COMPLETED
    )
    if (isCompleted) return

    const isActive = (
        milestone.status
        === MilestoneStatus.ACTIVE
    )
    if (!isActive)
        throw errorFactory.generic.conflict(
            'Only ACTIVE milestones can '
            + 'be completed'
        )

    await tx.milestone.update({
        where: { id: milestoneId },
        data: {
            status: MilestoneStatus.COMPLETED,
            completedAt: new Date()
        }
    })

    const nextMilestone = await tx.milestone.findFirst({
        where: {
            goalId,
            status: { not: MilestoneStatus.COMPLETED }
        },
        orderBy: { order: 'asc' }
    })

    if (nextMilestone) {
        await tx.milestone.update({
            where: { id: nextMilestone.id },
            data: { status: MilestoneStatus.ACTIVE }
        })
    } else {
        await tx.recoveryGoal.update({
            where: { id: goalId },
            data: {
                status: GoalStatus.COMPLETED,
                completedAt: new Date()
            }
        })
    }
}

export const activateFirstLockedMilestone = async (
    goalId: string,
    client: Client = Prisma
): Promise<void> => {
    const firstLocked = await client.milestone.findFirst({
        where: { goalId, status: MilestoneStatus.LOCKED },
        orderBy: { order: 'asc' }
    })
    if (firstLocked) {
        await client.milestone.update({
            where: { id: firstLocked.id },
            data: { status: MilestoneStatus.ACTIVE }
        })
    }
}

export const lockNonCompletedMilestones = async (
    goalId: string,
    client: Client = Prisma
): Promise<void> => {
    await client.milestone.updateMany({
        where: {
            goalId,
            status: { not: MilestoneStatus.COMPLETED }
        },
        data: { status: MilestoneStatus.LOCKED }
    })
}

export const updateMilestone = async (
    id: string,
    data: {
        title?: string
        description?: string | null
        order?: number
    },
    client: Client = Prisma
): Promise<MilestoneType | null> => {
    const updateData: {
        title?: string
        description?: string | null
        order?: number
    } = {}
    if (data.title !== undefined)
        updateData.title = data.title
    if (data.description !== undefined)
        updateData.description = data.description
    if (data.order !== undefined)
        updateData.order = data.order

    const milestone = await client.milestone.update({
        where: { id },
        data: updateData
    })

    return milestone ? convertMilestoneToDTO(milestone) : null
}

export const deleteMilestone = async (
    id: string,
    client: Client = Prisma
): Promise<void> => {
    await client.milestone.delete({
        where: { id }
    })
}

export const getGoalsStats = async (
    profileId: string,
    filters?: StatsFilter
): Promise<{
    totalCreated: number
    completed: number
    active: number
    paused: number
    byCategory: Record<string, number>
}> => {
    const baseWhere = {
        profileId
    }

    const hasDateFilter = (
        filters?.fromDate || filters?.toDate
    )
    const dateFilter = hasDateFilter
        ? {
            createdAt: {
                ...(
                    filters?.fromDate && {
                        gte: filters.fromDate
                    }
                ),
                ...(
                    filters?.toDate && {
                        lte: filters.toDate
                    }
                )
            }
        }
        : {}

    const categoryFilter = filters?.category
        ? {
            category: filters.category
                .toUpperCase() as GoalCategory
        }
        : {}

    const rows = await Prisma.recoveryGoal.groupBy({
        by: ['status', 'category'],
        where: {
            ...baseWhere,
            ...dateFilter,
            ...categoryFilter
        },
        _count: {
            _all: true
        }
    })

    const countByStatus = (status: GoalStatus) =>
        rows
            .filter((row) => row.status === status)
            .reduce((sum, row) => sum + row._count._all, 0)

    const byCategory: Record<
        string,
        number
    > = {}
    rows.forEach((row) => {
        byCategory[row.category] = (
            (byCategory[row.category] ?? 0) + row._count._all
        )
    })

    const totalCreated = rows.reduce(
        (sum, row) => sum + row._count._all,
        0
    )
    const completed = countByStatus(GoalStatus.COMPLETED)
    const active = countByStatus(GoalStatus.ACTIVE)
    const paused = countByStatus(GoalStatus.PAUSED)

    return {
        totalCreated,
        completed,
        active,
        paused,
        byCategory
    }
}

export const getMilestonesStats = async (
    profileId: string,
    filters?: StatsFilter
): Promise<{
    totalCreated: number
    completed: number
    active: number
    paused: number
}> => {
    const hasDateFilter = (
        filters?.fromDate || filters?.toDate
    )
    const dateFilter = hasDateFilter
        ? {
            createdAt: {
                ...(
                    filters?.fromDate && {
                        gte: filters.fromDate
                    }
                ),
                ...(
                    filters?.toDate && {
                        lte: filters.toDate
                    }
                )
            }
        }
        : {}

    const goalWhereCategory = filters?.category
        ? {
            category: filters.category
                .toUpperCase() as GoalCategory
        }
        : {}

    const rows = await Prisma.milestone.groupBy({
        by: ['status'],
        where: {
            goal: {
                profileId,
                ...goalWhereCategory
            },
            ...dateFilter
        },
        _count: {
            _all: true
        }
    })

    const countByStatus = (status: MilestoneStatus) =>
        rows.find((row) => row.status === status)?._count._all ?? 0

    const totalCreated = rows.reduce(
        (sum, row) => sum + row._count._all,
        0
    )
    const completed = countByStatus(MilestoneStatus.COMPLETED)
    const active = countByStatus(MilestoneStatus.ACTIVE)
    const paused = countByStatus(MilestoneStatus.LOCKED)

    return {
        totalCreated,
        completed,
        active,
        paused
    }
}

export const getCompletedDatesForStreak = async (
    profileId: string,
    filters?: StatsFilter
): Promise<Date[]> => {
    const hasDateFilter = (
        filters?.fromDate || filters?.toDate
    )
    const dateFilter = hasDateFilter
        ? {
            ...(
                filters?.fromDate && {
                    gte: filters.fromDate
                }
            ),
            ...(
                filters?.toDate && {
                    lte: filters.toDate
                }
            )
        }
        : undefined

    const completedGoals = await (
        Prisma.recoveryGoal.findMany({
            where: {
                profileId,
                status: GoalStatus.COMPLETED,
                completedAt: dateFilter,
                ...(
                    filters?.category && {
                        category: filters.category
                            .toUpperCase() as GoalCategory
                    }
                )
            },
            select: { completedAt: true }
        })
    )

    const completedMilestones = await (
        Prisma.milestone.findMany({
            where: {
                goal: {
                    profileId,
                    ...(
                        filters?.category && {
                            category: (
                                filters.category
                                    .toUpperCase() as GoalCategory
                            )
                        }
                    )
                },
                status: (
                    MilestoneStatus.COMPLETED
                ),
                completedAt: dateFilter
            },
            select: { completedAt: true }
        })
    )

    const dates = [
        ...completedGoals
            .map((g) => g.completedAt)
            .filter((d) => d !== null) as Date[],
        ...completedMilestones
            .map((m) => m.completedAt)
            .filter((d) => d !== null) as Date[]
    ]

    return dates
}
