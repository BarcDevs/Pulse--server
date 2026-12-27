import { Prisma } from '../../prisma/generated/prisma/client'
import {
    GUEST_CHECK_IN_LIMIT,
    GUEST_CHECK_IN_LIMIT_MESSAGE
} from '../constants/auth/authRules'
import { errorFactory } from '../errors/factory/ErrorFactory'
import {
    resolveCheckInDate,
    resolveTimestampInUserTimeZone
} from '../lib/checkInDateHelpers'
import {
    calculateAverageEnergy,
    calculateAverageMood,
    calculateAveragePain,
    calculateStreaks,
    calculateTopActivities
} from '../lib/checkInStats'
import * as checkInAiJobModel from '../models/checkInAiJobModel'
import * as checkInModel from '../models/checkInModel'
import {
    getProfileContext,
    getProfileIdForUser
} from '../models/checkInModel'
import type {
    CheckInStatsType,
    CheckInType,
    NewCheckInType,
    UpdateCheckInType
} from '../types/data/CheckInType'
import type { CheckInQuery } from '../types/query'
import db from '../utils/prismaClient'

import { isBrokerBackend, tryPublishJob } from './checkInAiQueueService'

// The check-in and its AI job are saved in one transaction, so a version that
// should get insights cannot be saved without the job that produces them
const saveWithAiJob = async (
    userId: string,
    withJob: boolean,
    save: (db: Prisma.TransactionClient) => Promise<CheckInType>
): Promise<void> => {
    const jobId = await db.$transaction(
        async (tx: Prisma.TransactionClient) => {
            const { id } = await save(tx)

            return withJob
                ? checkInAiJobModel.enqueueJob(id, userId, tx)
                : null
        }
    )

    // Not awaited: the row is the record, publishing only speeds it up, and
    // the sweeper publishes what this misses
    if (jobId && isBrokerBackend()) void tryPublishJob(jobId)
}

export const getCheckIns = async (
    userId: string,
    query?: CheckInQuery
): Promise<CheckInType[]> => {
    const profileId = await getProfileIdForUser(userId)

    return checkInModel.getCheckIns(
        profileId,
        query?.limit
    )
}

type CheckInOptions = {
    isGuest?: boolean
}

// Bounds the AI cost of anonymous sessions; the client turns the 403 into
// the save-your-account prompt. Only a check-in for a new day counts: a guest
// at the limit can still edit today's
export const assertGuestCheckInAllowance = async (
    profileId: string
): Promise<void> => {
    const checkInCount =
        await checkInModel.countCheckIns(profileId)

    if (checkInCount >= GUEST_CHECK_IN_LIMIT)
        throw errorFactory.auth.forbidden(
            GUEST_CHECK_IN_LIMIT_MESSAGE
        )
}

export const createCheckIn = async (
    data: NewCheckInType,
    options: CheckInOptions = {}
): Promise<{
    checkIn: CheckInType
    created: boolean
}> => {
    const { id: profileId, timezone } =
        await getProfileContext(data.userId)
    const checkInDate = resolveCheckInDate(timezone)
    const createdAt = resolveTimestampInUserTimeZone(timezone)

    const existing = await checkInModel
        .findTodayCheckIn(profileId, checkInDate)

    if (
        options.isGuest
        && !existing
    )
        await assertGuestCheckInAllowance(profileId)

    const updateToday = async () => {
        const { userId: _userId, ...updateData } = data

        // A guest gets insights for the first submission only: every edit would
        // queue another AI run, and guests cost nothing to create
        await saveWithAiJob(
            data.userId,
            !options.isGuest,
            (tx) => checkInModel.updateCheckIn(
                profileId,
                checkInDate,
                updateData,
                createdAt,
                tx
            )
        )

        const checkIn = await checkInModel
            .findTodayCheckIn(profileId, checkInDate)

        return { checkIn: checkIn!, created: false }
    }

    if (existing) return updateToday()

    try {
        await saveWithAiJob(
            data.userId,
            true,
            (tx) => checkInModel.createCheckIn(
                data,
                profileId,
                checkInDate,
                createdAt,
                tx
            )
        )
    } catch (err: unknown) {
        // Another request created today's check-in first. Its transaction is
        // over, so the update runs in a new one
        if (
            err instanceof Prisma.PrismaClientKnownRequestError
            && err.code === 'P2002'
        )
            return updateToday()

        throw err
    }

    await checkInModel.updateUserLastCheckIn(data.userId)

    const checkIn = await checkInModel
        .findTodayCheckIn(profileId, checkInDate)

    return { checkIn: checkIn!, created: true }
}

export const updateCheckIn = async (
    data: UpdateCheckInType,
    options: CheckInOptions = {}
): Promise<CheckInType> => {
    const { id: profileId, timezone } =
        await getProfileContext(data.userId)
    const checkInDate = resolveCheckInDate(timezone)
    const updatedAt = resolveTimestampInUserTimeZone(timezone)

    const existing = await checkInModel
        .findTodayCheckIn(profileId, checkInDate)

    if (!existing)
        throw errorFactory.generic.notFound(`Today's check-in`)

    const { userId, ...updateData } = data

    await saveWithAiJob(
        userId,
        !options.isGuest,
        (tx) => checkInModel.updateCheckIn(
            profileId,
            checkInDate,
            updateData,
            updatedAt,
            tx
        )
    )
    await checkInModel.updateUserLastCheckIn(userId)

    const fetchedCheckIn = await checkInModel
        .findTodayCheckIn(profileId, checkInDate)
    return fetchedCheckIn!
}

export const getCheckInStats = async (
    userId: string
): Promise<CheckInStatsType> => {
    const {
        id: profileId,
        timezone
    } = await getProfileContext(userId)

    const checkIns = await checkInModel
        .getCheckInsForStats(profileId)

    const totalCheckIns = checkIns.length

    return {
        totalCheckIns,
        averageMoodScore: calculateAverageMood(checkIns),
        averagePainLevel: calculateAveragePain(checkIns),
        averageEnergyLevel: calculateAverageEnergy(checkIns),
        topActivities: calculateTopActivities(checkIns),
        ...calculateStreaks(
            checkIns.map((c) => c.checkInDate),
            timezone
        )
    }
}