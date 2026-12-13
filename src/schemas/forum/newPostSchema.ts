import { z } from 'zod'

import { POST_LIMITS } from '../../constants/forum/postLimits'
import { bodyField, tagsField } from '../utils/fields'

export const newPostSchema = z.object({
    title: z.string('Title is required').max(POST_LIMITS.MAX_TITLE_LENGTH),
    body: bodyField('Body is required'),
    category: z.string('Category is required'),
    tags: tagsField,
    isAnonymous: z.boolean().optional()
})

export type NewPostType = z.infer<typeof newPostSchema>
