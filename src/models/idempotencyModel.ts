import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import type { IdempotencyClaim } from '../types/data/IdempotencyType'
import Prisma from '../utils/prismaClient'

type Client = PrismaTypes.TransactionClient

const keyOf = ({
    scope,
    operation,
    key
}: IdempotencyClaim) => ({
    scope,
    operation,
    key
})

export const deleteExpiredKey = async (
    claim: IdempotencyClaim,
    cutoff: Date,
    tx: Client
): Promise<void> => {
    await tx.idempotencyKey.deleteMany({
        where: {
            ...keyOf(claim),
            createdAt: { lt: cutoff }
        }
    })
}

// ON CONFLICT DO NOTHING: a parallel request with the same key waits here for
// the first one to commit, then learns it was not first
export const insertKey = async (
    claim: IdempotencyClaim,
    tx: Client
): Promise<boolean> => {
    const { count } = await tx.idempotencyKey.createMany({
        data: [{
            ...keyOf(claim),
            payloadHash: claim.payloadHash,
            userId: claim.userId
        }],
        skipDuplicates: true
    })

    return count > 0
}

export const findKey = (
    claim: IdempotencyClaim,
    tx: Client
) =>
    tx.idempotencyKey.findUniqueOrThrow({
        where: {
            scope_operation_key: keyOf(claim)
        }
    })

export const setKeyResource = async (
    claim: IdempotencyClaim,
    resourceId: string,
    tx: Client
): Promise<void> => {
    await tx.idempotencyKey.update({
        where: {
            scope_operation_key: keyOf(claim)
        },
        data: { resourceId }
    })
}

export const deleteKeysCreatedBefore = (cutoff: Date) =>
    Prisma.idempotencyKey.deleteMany({
        where: {
            createdAt: { lt: cutoff }
        }
    })
