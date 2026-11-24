import Prisma from '../utils/prismaClient'

export const findAccountIdsDeletedBefore = async (
    cutoff: Date
): Promise<string[]> => {
    const users = await Prisma.user.findMany({
        where: {
            active: false,
            deletedAt: {
                lte: cutoff
            }
        },
        select: { id: true }
    })

    return users.map(({ id }) => id)
}

// Deleting the user cascades to the profile and everything under it
export const deleteAccountsByIds = (ids: string[]) =>
    Prisma.user.deleteMany({
        where: {
            id: { in: ids },
            active: false
        }
    })
