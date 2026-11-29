import Prisma from '../utils/prismaClient'

// First touch wins: a user who already has a source keeps it
export const createIfAbsent = async (
    userId: string,
    source: string
): Promise<void> => {
    await Prisma.userReferral.upsert({
        where: { userId },
        create: {
            userId,
            source
        },
        update: {}
    })
}
