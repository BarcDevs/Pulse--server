import { z } from 'zod'

import {
    CHAT_LOCALES,
    CHAT_MESSAGE_MAX_LENGTH
} from '../../constants/chat/chat'

export const sendMessageSchema = z.object({
    conversationId: z.uuid('Conversation id is invalid')
        .nullable()
        .optional(),
    content: z.string('Message is required')
        .trim()
        .min(1, 'Message is required')
        .max(
            CHAT_MESSAGE_MAX_LENGTH,
            `Message must be at most ${CHAT_MESSAGE_MAX_LENGTH} characters`
        ),
    locale: z.enum(CHAT_LOCALES, 'Locale is invalid')
})

export type SendMessageType = z.infer<typeof sendMessageSchema>
