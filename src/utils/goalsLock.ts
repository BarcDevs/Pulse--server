import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'

import Prisma from './prismaClient'

// Every write to a user's goals or milestones runs here. The profile row is
// the one lock they share, so a status read inside it cannot go stale, and two
// writes cannot take goal rows in opposite orders
export const withGoalsLock = <T>(
    profileId: string,
    write: (tx: PrismaTypes.TransactionClient) => Promise<T>
): Promise<T> =>
    Prisma.$transaction(async (tx: PrismaTypes.TransactionClient) => {
        await tx.$executeRaw`SELECT id
                             FROM "Profile"
                             WHERE id = ${profileId} FOR NO KEY UPDATE`

        return write(tx)
    })
