import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import Prisma from '../utils/prismaClient'

const expired = (cutoff: Date) => ({
    active: false,
    deletedAt: {
        lte: cutoff
    }
})

export const findAccountIdsDeletedBefore = async (
    cutoff: Date
): Promise<string[]> => {
    const users = await Prisma.user.findMany({
        where: expired(cutoff),
        select: { id: true }
    })

    return users.map(({ id }) => id)
}

// The account goes first, so it cannot be restored once anything of it is
// erased. The same transaction notes that its chat data is still to be erased.
// False when the owner restored the account in the meantime
export const deleteExpiredAccount = (
    id: string,
    cutoff: Date
): Promise<boolean> =>
    Prisma.$transaction(async (tx: PrismaTypes.TransactionClient) => {
        // Deleting the user cascades to the profile and everything under it
        const { count } = await tx.user.deleteMany({
            where: {
                id,
                ...expired(cutoff)
            }
        })
        if (!count) return false

        await tx.pendingChatErasure.create({
            data: { userId: id }
        })

        return true
    })

export const findPendingChatErasures = async (): Promise<string[]> => {
    const pending = await Prisma.pendingChatErasure.findMany()

    return pending.map(({ userId }) => userId)
}

export const removePendingChatErasure = async (
    userId: string
): Promise<void> => {
    await Prisma.pendingChatErasure.delete({
        where: { userId }
    })
}
