import { z } from 'zod'

import {
    referralFunnelEvents,
    startFunnelEvents
} from '../../constants/referral'

export const referralEventSchema = z.object({
    type: z.enum([
        ...(Object.keys(referralFunnelEvents) as (keyof typeof referralFunnelEvents)[]),
        ...startFunnelEvents
    ])
})

export type ReferralEventType = z.infer<typeof referralEventSchema>
