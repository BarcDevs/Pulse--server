import { createHash } from 'crypto'
import type { Request } from 'express'

import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import { CHAT_HEADERS } from '../constants/chat/chat'
import type { IdempotentOperation } from '../constants/idempotency'
import {
    ANONYMOUS_SCOPE,
    IDEMPOTENCY_KEY_TTL_MS
} from '../constants/idempotency'
import { errorFactory } from '../errors/factory/ErrorFactory'
import * as idempotencyModel from '../models/idempotencyModel'
import { idempotencyKeySchema } from '../schemas/chat/idempotencyKeySchema'
import type { IdempotencyClaim } from '../types/data/IdempotencyType'
import { validateAndExtract } from '../utils/controllerHelpers'

// Undefined when the client sent no key, so older clients keep working
export const readClaim = (
    req: Request,
    operation: IdempotentOperation,
    payload: unknown
): IdempotencyClaim | undefined => {
    const key = validateAndExtract<string | undefined>(
        idempotencyKeySchema,
        req.header(CHAT_HEADERS.IDEMPOTENCY_KEY)
    )
    if (!key) return undefined

    return {
        scope: req.userId ?? ANONYMOUS_SCOPE,
        operation,
        key,
        payloadHash: createHash('sha256')
            .update(JSON.stringify(payload))
            .digest('hex'),
        userId: req.userId
    }
}

type CreateOnce<T> = {
    create: () => Promise<T>
    idOf: (resource: T) => string
    load: (id: string) => Promise<T | null>
}

// Creates the resource, or returns the one an earlier request with the same
// key created. `tx` must be the transaction that `create` writes in, so the
// key and the resource are saved together or not at all
export const createOnce = async <T>(
    claim: IdempotencyClaim,
    tx: PrismaTypes.TransactionClient,
    {
        create,
        idOf,
        load
    }: CreateOnce<T>
): Promise<{ resource: T, replayed: boolean }> => {
    const cutoff = new Date(Date.now() - IDEMPOTENCY_KEY_TTL_MS)
    await idempotencyModel.deleteExpiredKey(
        claim,
        cutoff,
        tx
    )

    if (await idempotencyModel.insertKey(claim, tx)) {
        const resource = await create()
        await idempotencyModel.setKeyResource(
            claim,
            idOf(resource),
            tx
        )

        return { resource, replayed: false }
    }

    const stored = await idempotencyModel.findKey(claim, tx)

    if (stored.payloadHash !== claim.payloadHash)
        throw errorFactory.generic.conflict(
            'This idempotency key was already used for a different request'
        )

    const resource = stored.resourceId
        ? await load(stored.resourceId)
        : null

    if (!resource)
        throw errorFactory.generic.conflict(
            'The request with this idempotency key was already processed'
        )

    return { resource, replayed: true }
}
