import { z } from 'zod'

import { referralLabelPattern } from '../../constants/referral'

const label = z.string()
    .trim()
    .toLowerCase()
    .regex(referralLabelPattern, 'Value is invalid')
    .optional()

// A link may carry any of the three, or none; an empty capture is refused
export const captureReferralSchema = z.object({
    source: label,
    utmSource: label,
    utmCampaign: label
}).refine(
    ({
        source,
        utmSource,
        utmCampaign
    }) => Boolean(source || utmSource || utmCampaign),
    'At least one value is required'
)

export type CaptureReferralType = z.infer<typeof captureReferralSchema>
