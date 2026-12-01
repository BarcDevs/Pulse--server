import type { WebSocket } from 'ws'
import { WebSocket as WsSocket } from 'ws'

import {
    CHAT_EVENT_TYPE_PREFIX,
    CHAT_WS_MAX_SOCKETS_PER_USER
} from '../../constants/chat/chat'
import logger from '../../utils/logger'

import {
    subscribeToUser,
    unsubscribeFromUser
} from './chatEventSubscriber'

const socketsByUser = new Map<string, Set<WebSocket>>()

const logSubscribeFailure = (action: string, error: Error) => {
    logger.warn(`Chat ${action} failed: ${error.message}`)
}

export const addSocket = (userId: string, socket: WebSocket): void => {
    const sockets = socketsByUser.get(userId) ?? new Set<WebSocket>()

    if (sockets.size === 0) {
        socketsByUser.set(userId, sockets)
        subscribeToUser(userId).catch(
            (error: Error) => logSubscribeFailure('subscribe', error)
        )
    }

    sockets.add(socket)

    if (sockets.size > CHAT_WS_MAX_SOCKETS_PER_USER) {
        const [oldest] = sockets
        oldest.close()
        sockets.delete(oldest)
    }
}

export const removeSocket = (userId: string, socket: WebSocket): void => {
    const sockets = socketsByUser.get(userId)

    if (!sockets) return

    sockets.delete(socket)

    if (sockets.size === 0) {
        socketsByUser.delete(userId)
        unsubscribeFromUser(userId).catch(
            (error: Error) => logSubscribeFailure('unsubscribe', error)
        )
    }
}

const isChatEvent = (payload: string): boolean => {
    try {
        const { type } = JSON.parse(payload) as { type?: unknown }

        return typeof type === 'string'
            && type.startsWith(CHAT_EVENT_TYPE_PREFIX)
    } catch {
        return false
    }
}

// Pub/Sub is at-most-once; a socket that is not open just misses the event
// and recovers through the messages endpoint.
export const dispatchChatEvent = (
    userId: string,
    payload: string
): void => {
    if (!isChatEvent(payload)) {
        logger.warn('Chat event dropped: not a message event')
        return
    }

    socketsByUser.get(userId)?.forEach((socket) => {
        if (socket.readyState === WsSocket.OPEN) socket.send(payload)
    })
}

export const closeAllSockets = (): void => {
    socketsByUser.forEach((sockets) => {
        sockets.forEach((socket) => socket.close())
    })
    socketsByUser.clear()
}
