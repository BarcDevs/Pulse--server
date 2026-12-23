import type { IdempotentOperation } from '../../constants/idempotency'

export type IdempotencyClaim = {
    scope: string
    operation: IdempotentOperation
    key: string
    payloadHash: string
    userId?: string
}
