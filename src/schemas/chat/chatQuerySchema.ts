import { z } from 'zod'

import { CHAT_PAGE_LIMIT_MAX } from '../../constants/chat/chat'
import { cursorField } from '../utils/fields'

export const chatPageQuerySchema = z.object({
    cursor: cursorField,
    limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(CHAT_PAGE_LIMIT_MAX)
        .optional()
})

export const conversationParamsSchema = z.object({
    conversationId: z.uuid('Conversation id is invalid')
})

export type ChatPageQueryType = z.infer<typeof chatPageQuerySchema>
export type ConversationParamsType
    = z.infer<typeof conversationParamsSchema>
