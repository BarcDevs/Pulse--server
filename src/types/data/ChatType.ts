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
}

export type ChatConversationType = {
    id: string
    title: string
    updatedAt: string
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
