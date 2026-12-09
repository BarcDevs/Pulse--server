import { z } from 'zod'

import {
    INVALID_EMAIL_TLD,
    TERMS_VERSION_MAX_LENGTH
} from '../../constants/auth/authRules'

import { newPasswordField } from './passwordFormat'

export const signupSchema = z.object({
    firstName: z.string('First name is required')
        .regex(/^[a-zA-Z0-9]+$/, 'Must be alphanumeric'),
    lastName: z.string('Last name is required')
        .regex(/^[a-zA-Z0-9]+$/, 'Must be alphanumeric'),
    username: z.string()
        .min(3, 'Username must be at least 3 characters')
        .max(30, 'Username must be 30 characters or fewer')
        .regex(/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores')
        .optional(),
    email: z.email('Email is required')
        .toLowerCase()
        .refine(
            (email) => !email.endsWith(INVALID_EMAIL_TLD),
            'Email is not valid'
        ),
    password: newPasswordField('Password is required'),
    acceptTerms: z.boolean().optional(),
    termsVersion: z.string()
        .max(TERMS_VERSION_MAX_LENGTH)
        .optional(),
    privacyVersion: z.string()
        .max(TERMS_VERSION_MAX_LENGTH)
        .optional(),
    acceptReminderEmails: z.boolean().optional()
})

export type SignupType = z.infer<typeof signupSchema>
