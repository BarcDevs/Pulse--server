import { z } from 'zod'

import {
    guardrailStatsDefaultDays,
    guardrailStatsMaxDays
} from '../../constants/chat/guardrailStats'

export const guardrailStatsQuerySchema = z.object({
    days: z.coerce
        .number()
        .int()
        .min(1)
        .max(guardrailStatsMaxDays)
        .default(guardrailStatsDefaultDays)
})

export type GuardrailStatsQueryType
    = z.infer<typeof guardrailStatsQuerySchema>
