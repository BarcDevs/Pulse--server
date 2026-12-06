import { z } from 'zod'

import { referralFunnelEvents } from '../../constants/referral'

export const referralEventSchema = z.object({
    type: z.enum(
        Object.keys(referralFunnelEvents) as [
            keyof typeof referralFunnelEvents,
            ...(keyof typeof referralFunnelEvents)[]
        ]
    )
})

export type ReferralEventType = z.infer<typeof referralEventSchema>
