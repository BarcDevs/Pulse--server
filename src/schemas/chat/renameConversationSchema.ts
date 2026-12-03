import { z } from 'zod'

import { CHAT_TITLE_MAX_LENGTH } from '../../constants/chat/chat'

export const renameConversationSchema = z.object({
    title: z
        .string()
        .trim()
        .min(1, 'Title is required')
        .max(CHAT_TITLE_MAX_LENGTH, 'Title is too long')
})

export type RenameConversationType = z.infer<typeof renameConversationSchema>
