export const CHAT_ROUTE_SEGMENT = '/chat'

export const CHAT_HEADERS = {
    API_KEY: 'X-Internal-API-Key',
    USER_ID: 'X-User-ID',
    REQUEST_ID: 'X-Request-ID',
    TRACEPARENT: 'traceparent',
    IDEMPOTENCY_KEY: 'Idempotency-Key'
} as const

// Pre-check only; the Python service owns the real cap and answers 422.
export const CHAT_MESSAGE_MAX_LENGTH = 2000
// Must match TITLE_MAX_LENGTH in the chat service
export const CHAT_TITLE_MAX_LENGTH = 60

// The chat service rejects a profile value longer than this with 422, so the
// server cuts it instead of failing the whole message
export const CHAT_PROFILE_VALUE_MAX_LENGTH = 100

export const CHAT_IDEMPOTENCY_KEY_MAX_LENGTH = 64

export const CHAT_LOCALES = ['he', 'en'] as const
// Conversations from before the language was stored are Hebrew
export const CHAT_DEFAULT_LOCALE = 'he'
// Continuing in another language waits for a summary from the model, up to
// 20 seconds per provider with two providers
export const CHAT_CONTINUE_TIMEOUT_MS = 45000

export const CHAT_PAGE_LIMIT_MAX = 50

export const CHAT_EVENT_CHANNEL_PREFIX = 'chat:user:'

// Upstream statuses that pass through to the browser. Anything else
// (401, 400, 5xx) is a config or contract bug on our side: 502, or 503 when
// the service is down.
export const CHAT_PASSTHROUGH_STATUSES = [404, 422, 429] as const

// Appended to /api/<apiVersion> from server config, never hardcoded
export const CHAT_WS_SUBPATH = '/chat/ws'

export const CHAT_WS_MAX_PAYLOAD_BYTES = 1024

export const CHAT_WS_MAX_SOCKETS_PER_USER = 5

export const CHAT_WS_HEARTBEAT_MS = 30000

export const CHAT_EVENT_TYPE_PREFIX = 'message.'
