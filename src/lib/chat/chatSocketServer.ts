import type { IncomingMessage, Server } from 'http'
import type { Duplex } from 'stream'
import type { WebSocket } from 'ws'
import { WebSocketServer } from 'ws'

import { serverConfig } from '../../../config'
import { ACCESS_TOKEN_COOKIE_NAME } from '../../constants/auth/cookieNames'
import {
    CHAT_WS_HEARTBEAT_MS,
    CHAT_WS_MAX_PAYLOAD_BYTES,
    CHAT_WS_SUBPATH
} from '../../constants/chat/chat'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { getSession } from '../../services/authService'
import { isAllowedOrigin } from '../../utils/isAllowedOrigin'
import logger from '../../utils/logger'

import {
    startChatEventSubscriber,
    stopChatEventSubscriber
} from './chatEventSubscriber'
import {
    addSocket,
    closeAllSockets,
    dispatchChatEvent,
    removeSocket
} from './chatSocketRegistry'

const chatSocketPath = (): string =>
    `/api/${serverConfig.apiVersion}${CHAT_WS_SUBPATH}`

type AliveSocket = WebSocket & { isAlive?: boolean }

const readCookie = (
    header: string | undefined,
    name: string
): string | undefined =>
    header
        ?.split(';')
        .map((part) => part.trim().split('='))
        .find(([key]) => key === name)?.[1]

const rejectUpgrade = (socket: Duplex, status: number): void => {
    socket.write(`HTTP/1.1 ${status} Rejected\r\nConnection: close\r\n\r\n`)
    socket.destroy()
}

// Same rules as reading over REST: a valid session cookie, a registered user
// (not a guest) and an allowed origin. The socket only pushes to the client;
// sending a message goes over REST, where the terms are checked. Returns the
// user id or null.
const authenticateUpgrade = async (
    request: IncomingMessage
): Promise<string | null> => {
    if (!isAllowedOrigin(request.headers.origin)) return null

    const session = await getSession(
        readCookie(request.headers.cookie, ACCESS_TOKEN_COOKIE_NAME)
    )

    return session && !session.isGuest
        ? session.userId
        : null
}

const watchSocket = (userId: string, socket: AliveSocket): void => {
    socket.isAlive = true
    socket.on('pong', () => {
        socket.isAlive = true
    })
    socket.on('close', () => removeSocket(userId, socket))
    socket.on('error', (error) => {
        logger.warn(`Chat socket error: ${error.message}`)
    })
    addSocket(userId, socket)
}

const startHeartbeat = (wss: WebSocketServer): NodeJS.Timeout =>
    setInterval(() => {
        wss.clients.forEach((client: AliveSocket) => {
            if (client.isAlive === false) {
                client.terminate()
                return
            }

            client.isAlive = false
            client.ping()
        })
    }, CHAT_WS_HEARTBEAT_MS)

// Returns the stop function for graceful shutdown.
export const attachChatSocket = (server: Server): (() => Promise<void>) => {
    const wss = new WebSocketServer({
        noServer: true,
        maxPayload: CHAT_WS_MAX_PAYLOAD_BYTES
    })

    startChatEventSubscriber(dispatchChatEvent)

    server.on('upgrade', (request, socket, head) => {
        const { pathname } = new URL(request.url ?? '', 'http://localhost')

        if (pathname !== chatSocketPath()) {
            rejectUpgrade(socket, HttpStatusCodes.NOT_FOUND)
            return
        }

        authenticateUpgrade(request)
            .then((userId) => {
                if (!userId) {
                    rejectUpgrade(socket, HttpStatusCodes.UNAUTHORIZED)
                    return
                }

                wss.handleUpgrade(request, socket, head, (ws) => {
                    watchSocket(userId, ws)
                })
            })
            .catch((error: Error) => {
                logger.warn(`Chat upgrade failed: ${error.message}`)
                rejectUpgrade(socket, HttpStatusCodes.INTERNAL_SERVER_ERROR)
            })
    })

    const heartbeat = startHeartbeat(wss)

    return async () => {
        clearInterval(heartbeat)
        closeAllSockets()
        wss.close()
        await stopChatEventSubscriber()
    }
}
