import { z } from 'zod'

import { referralSourcePattern } from '../../constants/referral'

export const captureReferralSchema = z.object({
    source: z.string('Source is required')
        .trim()
        .toLowerCase()
        .regex(referralSourcePattern, 'Source is invalid')
})

export type CaptureReferralType = z.infer<typeof captureReferralSchema>
