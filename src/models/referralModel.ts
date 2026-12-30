import type { StartFunnelEventType } from '../constants/referral'
import type { StartFunnelCountRow } from '../lib/referralFunnel'
import Prisma from '../utils/prismaClient'

export type ReferralData = {
    source?: string
    utmSource?: string
    utmCampaign?: string
}

export type ReferralStatsRow = {
    source: string | null
    utmSource: string | null
    utmCampaign: string | null
    total: number
    guests: number
    registered: number
    verified: number
    deleted: number
}

// First touch wins: a user who already has a referral keeps it
export const createIfAbsent = async (
    userId: string,
    data: ReferralData
): Promise<void> => {
    await Prisma.userReferral.upsert({
        where: { userId },
        create: {
            userId,
            ...data
        },
        update: {}
    })
}

export const createVisit = async (
    data: ReferralData
): Promise<void> => {
    await Prisma.referralVisit.create({ data })
}

// First time wins: only a row that has no time for the step yet is touched.
// A user with no referral has no row, so nothing happens for them
export const markStep = async (
    userId: string,
    step: 'registeredAt' | 'saveDialogAt' | 'dashboardAt'
): Promise<void> => {
    await Prisma.userReferral.updateMany({
        where: {
            userId,
            [step]: null
        },
        data: { [step]: new Date() }
    })
}

export const findSource = async (
    userId: string
): Promise<string | null> => {
    const referral = await Prisma.userReferral.findUnique({
        where: { userId },
        select: { source: true }
    })

    return referral?.source ?? null
}

// No user id on purpose: the row cannot be tied back to a visitor
export const createStartEvent = async (
    type: StartFunnelEventType,
    source: string | null
): Promise<void> => {
    await Prisma.startFunnelEvent.create({
        data: {
            type,
            source
        }
    })
}

export const getStartEventCounts = (
    from: Date,
    to: Date
) => Prisma.$queryRaw<StartFunnelCountRow[]>`
    SELECT "type", "source", COUNT(*)::int AS "total"
    FROM "StartFunnelEvent"
    WHERE "createdAt" >= ${from} AND "createdAt" <= ${to}
    GROUP BY "type", "source"
`

// A referral row is never deleted: when its user is purged the row stays with
// userId null, so the LEFT JOIN keeps it and counts it as `deleted`
export const getStats = (
    from: Date,
    to: Date
) => Prisma.$queryRaw<ReferralStatsRow[]>`
    SELECT
        r."source",
        r."utmSource",
        r."utmCampaign",
        COUNT(*)::int AS "total",
        (COUNT(*) FILTER (WHERE u."isGuest" = true))::int AS "guests",
        (COUNT(*) FILTER (WHERE u."isGuest" = false))::int AS "registered",
        (COUNT(*) FILTER (WHERE u."emailVerifiedAt" IS NOT NULL))::int AS "verified",
        (COUNT(*) FILTER (WHERE u."id" IS NULL))::int AS "deleted"
    FROM "UserReferral" r
    LEFT JOIN "User" u ON u."id" = r."userId"
    WHERE r."createdAt" >= ${from} AND r."createdAt" <= ${to}
    GROUP BY r."source", r."utmSource", r."utmCampaign"
    ORDER BY "total" DESC, r."source" ASC NULLS LAST
`

export type FunnelUserQueryRow = {
    id: string
    source: string | null
    createdAt: Date
    registeredAt: Date | null
    saveDialogAt: Date | null
    dashboardAt: Date | null
    isGuest: boolean | null
    hasGoogle: boolean | null
    emailVerified: boolean | null
    checkInDates: Date[] | null
}

// Read-only. One row per referral with flags and check-in days, no email or name
export const getFunnelUsers = (from: Date, to: Date) =>
    Prisma.$queryRaw<FunnelUserQueryRow[]>`
    SELECT
        r."id",
        r."source",
        r."createdAt",
        r."registeredAt",
        r."saveDialogAt",
        r."dashboardAt",
        u."isGuest" AS "isGuest",
        (u."googleId" IS NOT NULL) AS "hasGoogle",
        (u."emailVerifiedAt" IS NOT NULL) AS "emailVerified",
        ARRAY(
            SELECT c."createdAt"
            FROM "DailyCheckIn" c
            JOIN "Profile" p ON p."id" = c."profileId"
            WHERE p."userId" = r."userId"
            ORDER BY c."createdAt"
        ) AS "checkInDates"
    FROM "UserReferral" r
    LEFT JOIN "User" u ON u."id" = r."userId"
    WHERE r."createdAt" >= ${from} AND r."createdAt" <= ${to}
`

export const getVisitCounts = (from: Date, to: Date) =>
    Prisma.$queryRaw<{ source: string | null, visits: number }[]>`
    SELECT "source", COUNT(*)::int AS "visits"
    FROM "ReferralVisit"
    WHERE "createdAt" >= ${from} AND "createdAt" <= ${to}
    GROUP BY "source"
`
