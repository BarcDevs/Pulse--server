import { IDEMPOTENCY_KEY_TTL_MS } from '../constants/idempotency'
import { deleteKeysCreatedBefore } from '../models/idempotencyModel'
import { scheduleDailyJob } from '../utils/scheduleDailyJob'

export const purgeExpiredIdempotencyKeys = () =>
    deleteKeysCreatedBefore(new Date(Date.now() - IDEMPOTENCY_KEY_TTL_MS))

export const scheduleIdempotencyKeyRetention = () =>
    scheduleDailyJob('Idempotency key cleanup failed', purgeExpiredIdempotencyKeys)
