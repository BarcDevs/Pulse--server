import { z } from 'zod'

import { bodyField } from '../utils/fields'

export const updateReplySchema = z.object({
    body: bodyField().optional()
})

export type UpdateReplyType = z.infer<typeof updateReplySchema>
