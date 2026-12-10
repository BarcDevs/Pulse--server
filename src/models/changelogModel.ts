import Prisma from '../utils/prismaClient'

export type ChangelogRow = {
    version: string
    sortKey: number
    itemsHe: string[]
    itemsEn: string[]
}

export type UnseenChangelogFilter = {
    afterKey: number
    upToKey: number
    publishedAfter: Date
    take: number
}

// Makes the table match the entries file: rows missing from it are removed,
// the rest are created or updated. Safe to run from two containers at once
export const replaceAll = async (
    rows: ChangelogRow[]
): Promise<void> => {
    await Prisma.$transaction([
        Prisma.changelogEntry.deleteMany({
            where: { version: { notIn: rows.map(({ version }) => version) } }
        }),
        ...rows.map(({
            version,
            ...data
        }) => Prisma.changelogEntry.upsert({
            where: { version },
            create: {
                version,
                ...data
            },
            update: data
        }))
    ])
}

export const findUnseen = ({
    afterKey,
    upToKey,
    publishedAfter,
    take
}: UnseenChangelogFilter) => Prisma.changelogEntry.findMany({
    where: {
        sortKey: {
            gt: afterKey,
            lte: upToKey
        },
        publishedAt: { gt: publishedAfter }
    },
    orderBy: { sortKey: 'desc' },
    take
})

export const getSeenState = (userId: string) =>
    Prisma.user.findUnique({
        where: { id: userId },
        select: {
            createdAt: true,
            lastSeenChangelogKey: true
        }
    })

// Only moves forward, so a late request from another tab never brings back
// entries the user already closed
export const markSeen = async (
    userId: string,
    sortKey: number
): Promise<void> => {
    await Prisma.user.updateMany({
        where: {
            id: userId,
            OR: [
                { lastSeenChangelogKey: null },
                { lastSeenChangelogKey: { lt: sortKey } }
            ]
        },
        data: { lastSeenChangelogKey: sortKey }
    })
}
