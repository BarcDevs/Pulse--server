import { z } from 'zod'

import { changelogVersionPattern } from '../../constants/changelog'

const version = z.string().regex(changelogVersionPattern)

export const unseenChangelogQuerySchema = z.object({
    clientVersion: version
})

export const markChangelogSeenSchema = z.object({
    version
})

export type UnseenChangelogQueryType = z.infer<typeof unseenChangelogQuerySchema>

export type MarkChangelogSeenType = z.infer<typeof markChangelogSeenSchema>
