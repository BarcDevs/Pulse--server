import { z } from 'zod'

import { TERMS_VERSION_MAX_LENGTH } from '../../constants/auth/authRules'

// For a signed-in user who has not accepted yet: the popup after sign-in
export const acceptTermsSchema = z.object({
    acceptTerms: z.literal(true),
    termsVersion: z.string()
        .min(1)
        .max(TERMS_VERSION_MAX_LENGTH),
    privacyVersion: z.string()
        .min(1)
        .max(TERMS_VERSION_MAX_LENGTH),
    acceptReminderEmails: z.boolean().optional()
})

export type AcceptTermsType = z.infer<typeof acceptTermsSchema>
