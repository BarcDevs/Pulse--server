import type { CHAT_LOCALES } from '../../constants/chat/chat'

export type ChatLocale = typeof CHAT_LOCALES[number]

export type ChatMessageStatus
    = 'complete' | 'streaming' | 'failed' | 'blocked'

export type ChatMessageType = {
    id: string
    role: 'user' | 'assistant'
    content: string
    status: ChatMessageStatus
    createdAt: string
    suggestions?: string[]
    // true when the fallback model wrote this reply because the main one failed
    fallbackUsed: boolean
    // true for the opening summary of a conversation continued in another language
    isSummary: boolean
}

export type ChatConversationType = {
    id: string
    title: string
    updatedAt: string
    locale: ChatLocale
}

export type ChatAcceptedType = {
    conversationId: string
    messageId: string
    status: 'accepted'
}

export type ChatPageType<T> = {
    items: T[]
    nextCursor: string | null
}
