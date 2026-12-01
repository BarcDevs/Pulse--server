import { z } from 'zod'

import { CHAT_IDEMPOTENCY_KEY_MAX_LENGTH } from '../../constants/chat/chat'

export const idempotencyKeySchema = z.string()
    .regex(/^[A-Za-z0-9_-]+$/, 'Idempotency key is invalid')
    .max(
        CHAT_IDEMPOTENCY_KEY_MAX_LENGTH,
        `Idempotency key must be at most ${CHAT_IDEMPOTENCY_KEY_MAX_LENGTH} characters`
    )
    .optional()
