import 'dotenv/config'
import express, { type Express } from 'express'

import {
    appConfig,
    chatConfig,
    env,
    serverConfig
} from '../config'

import { verifyArgon2 } from './lib/argon2SelfTest'
import { startBackgroundWorkers } from './lib/backgroundWorkers'
import { isChatEnabled } from './lib/chat/chatClient'
import { isChatEventsEnabled } from './lib/chat/chatEventSubscriber'
import { attachChatSocket } from './lib/chat/chatSocketServer'
import { closeBroker } from './lib/queue/broker'
import { closeRedisClient } from './lib/redis/redisClient'
import exposeProductionApp from './middlewares/exposeProductionApp'
import { declareRoutes } from './routes/declare_routes'
import { syncChangelog } from './services/changelogService'
import { verifyEmailTransport } from './utils/emailSender'
import { toLoggableError } from './utils/loggableError'
import logger from './utils/logger'
import prisma from './utils/prismaClient'
import { declareMiddlewares } from './middlewares'

const {
    protocol,
    url
} = serverConfig
const { start } = appConfig

const host = serverConfig.host || '127.0.0.1'

const port = serverConfig.port

const app: Express = express()

app.set('trust proxy', 1)

declareMiddlewares(app)

declareRoutes(app)
exposeProductionApp(app)

// Only start server when not in test environment
if (env !== 'test') {
    let stopCheckInAiWorker = async () => {}
    let stopChatSocket = async () => {}

    const server = app.listen(port, host, () => {
        const serverUrl = url
            .replace(/\{protocol}/g, protocol)
            .replace(/\{host}/g, host)
            .replace(/\{port}/g, port.toString())

        const message = `${start.replace(/\{0}/g, serverUrl)}`

        logger.info(message)

        verifyEmailTransport()
        verifyArgon2()
        syncChangelog().catch((error: unknown) => {
            logger.error('Changelog sync failed', toLoggableError(error))
        })
        stopCheckInAiWorker = startBackgroundWorkers()

        if (chatConfig.url && !chatConfig.apiVersion)
            logger.warn('CHAT_SERVICE_URL is set but CHAT_SERVICE_API_VERSION is not: chat stays off')

        if (isChatEnabled() && isChatEventsEnabled())
            stopChatSocket = attachChatSocket(server)
    })

    const shutdown = (signal: string) => {
        logger.info(`${signal} received, shutting down gracefully`)

        const workerStopped = Promise.all([
            stopCheckInAiWorker(),
            stopChatSocket()
        ])

        server.close(() => {
            workerStopped
                // Each open connection keeps the process alive after shutdown
                .then(() => Promise.all([
                    prisma.$disconnect(),
                    closeRedisClient(),
                    closeBroker()
                ]))
                .then(() => {
                    logger.info('Shutdown complete')
                })
                .catch((err: Error) => {
                    logger.error('Error during shutdown', { message: err.message })
                })
        })
    }

    process.on('SIGTERM', () => shutdown('SIGTERM'))
    process.on('SIGINT', () => shutdown('SIGINT'))
}

export default app
