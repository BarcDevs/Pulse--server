import { z } from 'zod'

import { POST_LIMITS } from '../../constants/forum/postLimits'

export const paginationFields = {
    limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .optional(),
    page: z.coerce
        .number()
        .int()
        .min(1)
        .optional()
}

// The id of the last item the client has; replaces page for deep lists
export const cursorField = z.string()
    .min(1)
    .max(100)
    .optional()

const visibleText = (html: string) =>
    html.replace(/<[^>]*>/g, '')
        .replace(/&(amp|lt|gt|quot|#39);/g, '_')
        .trim()

// A post or reply body: HTML from the editor, limited by the text it shows
export const bodyField = (requiredMessage?: string) => z
    .string(requiredMessage)
    .max(POST_LIMITS.MAX_BODY_HTML_LENGTH)
    .refine(
        (html) => visibleText(html).length <= POST_LIMITS.MAX_BODY_LENGTH,
        `Body must be ${POST_LIMITS.MAX_BODY_LENGTH} characters or fewer`
    )

export const tagNameField = z.string()
    .min(1)
    .max(100)

export const tagsField = z.array(tagNameField.max(POST_LIMITS.MAX_TAG_LENGTH))
    .max(POST_LIMITS.MAX_TAGS)
    .optional()

export const scoreField = z.number()
    .int()
    .min(1)
    .max(10)

export const activityItemField = z.string()
    .max(100)

export const futureDateField = z.string()
    .datetime({ offset: true })
    .refine(
        (date) => new Date(date) > new Date(),
        'Target date must be in the future'
    )
