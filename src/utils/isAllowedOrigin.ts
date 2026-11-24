import { isDev, serverConfig } from '../../config'

const normalizeUrl = (url: string) => url.replace(/\/$/, '')

// Shared by CORS and the chat WebSocket upgrade: a missing origin is a
// non-browser client (Postman, cURL, desktop apps) and is allowed.
export const isAllowedOrigin = (origin?: string): boolean => {
    if (!origin) return true

    const isLocalOrigin = isDev
        && (
            origin.startsWith('http://localhost:')
            || origin.startsWith('http://127.0.0.1:')
        )

    return isLocalOrigin
        || normalizeUrl(origin) === normalizeUrl(serverConfig.origin)
}
