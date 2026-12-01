import { z } from 'zod'

export const referralStatsQuerySchema = z.object({
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional()
}).refine(
    ({
        from,
        to
    }) => !from || !to || from <= to,
    '`from` must not be after `to`'
)

export type ReferralStatsQueryType = z.infer<typeof referralStatsQuerySchema>
