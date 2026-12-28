import { z } from 'zod'

import type { Prisma as PrismaTypes } from '../../../prisma/generated/prisma/client'
import {
    supportDiagnosticsMaxEntries,
    supportDiagnosticsMaxKeyLength,
    supportDiagnosticsMaxStringLength,
    supportLocaleMaxLength,
    supportPagePathMaxLength,
    supportViewportMaxLength
} from '../../constants/support/supportReport'
import { supportMessageMaxLength } from '../../constants/support/supportTopics'

type DiagnosticsObject = PrismaTypes.JsonObject

const isObject = (value: unknown): value is DiagnosticsObject =>
    typeof value === 'object'
    && value !== null
    && !Array.isArray(value)

// Counts every object key and array item, and stops as soon as the limit is
// passed, so a deeply nested value is never walked to the bottom
const exceedsEntries = (
    value: unknown,
    budget = { left: supportDiagnosticsMaxEntries }
): boolean => {
    if (typeof value !== 'object' || value === null)
        return false

    const children = Object.values(value)
    budget.left -= children.length

    return budget.left < 0
        || children.some(child => exceedsEntries(child, budget))
}

const hasLongString = (value: unknown): boolean => {
    if (typeof value === 'string')
        return value.length > supportDiagnosticsMaxStringLength

    if (typeof value !== 'object' || value === null)
        return false

    return Object.entries(value).some(([key, child]) =>
        key.length > supportDiagnosticsMaxKeyLength || hasLongString(child))
}

const diagnosticsSchema = z.string()
    .transform((text, ctx): DiagnosticsObject => {
        const fail = (message: string) => {
            ctx.addIssue({ code: 'custom', message })

            return z.NEVER
        }

        let parsed: unknown
        try {
            parsed = JSON.parse(text)
        } catch {
            return fail('Diagnostics must be valid JSON')
        }

        if (!isObject(parsed))
            return fail('Diagnostics must be a JSON object')

        if (exceedsEntries(parsed))
            return fail(`Diagnostics must have at most ${supportDiagnosticsMaxEntries} entries`)

        if (hasLongString(parsed))
            return fail(`Diagnostics keys must be at most ${supportDiagnosticsMaxKeyLength} and strings at most ${supportDiagnosticsMaxStringLength} characters`)

        return parsed
    })

export const supportReportSchema = z.object({
    message: z.string('Message is required')
        .trim()
        .min(1, 'Message is required')
        .max(
            supportMessageMaxLength,
            `Message must be at most ${supportMessageMaxLength} characters`
        ),
    pagePath: z.string('Page path is invalid')
        .max(
            supportPagePathMaxLength,
            `Page path must be at most ${supportPagePathMaxLength} characters`
        )
        .startsWith('/', 'Page path must start with /')
        .optional(),
    viewport: z.string('Viewport is invalid')
        .max(
            supportViewportMaxLength,
            `Viewport must be at most ${supportViewportMaxLength} characters`
        )
        .optional(),
    locale: z.string('Locale is invalid')
        .max(
            supportLocaleMaxLength,
            `Locale must be at most ${supportLocaleMaxLength} characters`
        )
        .optional(),
    diagnostics: diagnosticsSchema.optional()
})

export type SupportReportType
    = z.infer<typeof supportReportSchema>
