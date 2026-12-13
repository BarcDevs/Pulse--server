import { z } from 'zod'

import {
    changelogLimits,
    changelogVersionPattern
} from '../../constants/changelog'

const itemText = z.string()
    .trim()
    .min(1)
    .max(changelogLimits.maxItemChars)

export const changelogEntrySchema = z.object({
    version: z.string().regex(changelogVersionPattern),
    items: z.array(z.object({
        he: itemText,
        en: itemText
    }))
        .min(changelogLimits.minItems)
        .max(changelogLimits.maxItems)
})

export const changelogFileSchema = z.array(changelogEntrySchema)
    .refine(
        (entries) => new Set(entries.map(({ version }) => version)).size === entries.length,
        { message: 'Each changelog version appears once' }
    )

export type ChangelogFileEntry = z.infer<typeof changelogEntrySchema>
