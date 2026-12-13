import { z } from 'zod'

import { bodyField } from '../utils/fields'

export const newReplySchema = z.object({
    body: bodyField('Body is required')
        .refine((body) => body.length > 0),
    isAnonymous: z.boolean().optional()
})

export type NewReplyType = z.infer<typeof newReplySchema>
