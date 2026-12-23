import Prisma from '../utils/prismaClient'

// Claims every account past the cutoff in one write, before anything of it is
// erased. Accounts claimed by an earlier run that failed are picked up again
export const claimAccountsDeletedBefore = async (
    cutoff: Date
): Promise<string[]> => {
    const users = await Prisma.user.updateManyAndReturn({
        where: {
            active: false,
            deletedAt: {
                lte: cutoff
            }
        },
        data: {
            purgeStartedAt: new Date()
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
            active: false,
            purgeStartedAt: { not: null }
        }
    })
