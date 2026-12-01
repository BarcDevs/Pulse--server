export type ChatMessageStatus
    = 'complete' | 'streaming' | 'failed' | 'blocked'

export type ChatMessageType = {
    id: string
    role: 'user' | 'assistant'
    content: string
    status: ChatMessageStatus
    createdAt: string
    suggestions?: string[]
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
