import Redis from 'ioredis'

import { redisConfig } from '../../../config'
import { CHAT_EVENT_CHANNEL_PREFIX } from '../../constants/chat/chat'
import logger from '../../utils/logger'
import { isRedisEnabled } from '../redis/redisClient'

export type ChatEventListener = (userId: string, payload: string) => void

let subscriber: Redis | null = null

export const isChatEventsEnabled = (): boolean => isRedisEnabled()

// Its own connection: a subscribed connection can run no other command, and
// it must not carry the main client's keyPrefix, because the Python service
// publishes to the bare channel name. ioredis resubscribes on reconnect.
const createSubscriber = (listener: ChatEventListener): Redis => {
    const connection = new Redis({
        host: redisConfig.host,
        port: redisConfig.port,
        password: redisConfig.password || undefined,
        connectTimeout: redisConfig.connectTimeoutMs,
        retryStrategy: (attempt) => Math.min(attempt * 200, 5000)
    })

    connection.on('error', (error) => {
        logger.warn(`Chat subscriber error: ${error.message}`)
    })
    connection.on('message', (channel, payload) => {
        listener(channel.slice(CHAT_EVENT_CHANNEL_PREFIX.length), payload)
    })

    return connection
}

export const startChatEventSubscriber = (
    listener: ChatEventListener
): void => {
    if (!isChatEventsEnabled() || subscriber) return

    subscriber = createSubscriber(listener)
}

export const subscribeToUser = async (userId: string): Promise<void> => {
    await subscriber?.subscribe(`${CHAT_EVENT_CHANNEL_PREFIX}${userId}`)
}

export const unsubscribeFromUser = async (userId: string): Promise<void> => {
    await subscriber?.unsubscribe(`${CHAT_EVENT_CHANNEL_PREFIX}${userId}`)
}

export const stopChatEventSubscriber = async (): Promise<void> => {
    if (!subscriber) return

    const closing = subscriber
    subscriber = null
    await closing.quit().catch(() => closing.disconnect())
}
