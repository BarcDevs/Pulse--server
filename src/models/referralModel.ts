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

export const getStats = (
    from: Date,
    to: Date
) => Prisma.$queryRaw<ReferralStatsRow[]>`
    SELECT
        r."source",
        r."utmSource",
        r."utmCampaign",
        COUNT(*)::int AS "total",
        (COUNT(*) FILTER (WHERE u."isGuest"))::int AS "guests",
        (COUNT(*) FILTER (WHERE NOT u."isGuest"))::int AS "registered",
        (COUNT(*) FILTER (WHERE u."emailVerifiedAt" IS NOT NULL))::int AS "verified"
    FROM "UserReferral" r
    JOIN "User" u ON u."id" = r."userId"
    WHERE r."createdAt" >= ${from} AND r."createdAt" <= ${to}
    GROUP BY r."source", r."utmSource", r."utmCampaign"
    ORDER BY "total" DESC, r."source" ASC NULLS LAST
`
