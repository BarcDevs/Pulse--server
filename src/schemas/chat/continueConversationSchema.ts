import { z } from 'zod'

import { CHAT_LOCALES } from '../../constants/chat/chat'

export const continueConversationSchema = z.object({
    locale: z.enum(CHAT_LOCALES, 'Locale is invalid')
})

export type ContinueConversationType
    = z.infer<typeof continueConversationSchema>
