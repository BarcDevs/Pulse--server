export const AI_MODEL_CHAT_PATH = '/model'

// Fail fast: this is a status endpoint, never wait on a slow chat service
export const AI_MODEL_CHAT_TIMEOUT_MS = 3000

export const AiModelChatStatus = {
    OK: 'ok',
    DISABLED: 'disabled',
    UNAVAILABLE: 'unavailable'
} as const
