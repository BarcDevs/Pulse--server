import compression from 'compression'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import express, { type Express } from 'express'
import helmet from 'helmet'
import hpp from 'hpp'
import path from 'path'

import { isAllowedOrigin } from '../utils/isAllowedOrigin'

import { loggerMiddleware } from './loggerMiddleWare'
import { rateLimiter } from './rateLimiting'
import { sanitizeData } from './sanitaization'

export const declareMiddlewares = (app: Express) => {
    // Middlewares
    app.use(cookieParser())
    app.use(helmet())
    app.use(compression())
    app.use(
        cors({
            credentials: true,
            origin: (origin, callback) => {
                if (isAllowedOrigin(origin)) {
                    callback(null, true)
                } else {
                    callback(new Error('Not allowed by CORS'))
                }
            }
        })
    )
    app.use(loggerMiddleware)
    app.use(express.json())
    app.use(express.urlencoded({
        extended: false
    }))
    app.use(express.static(
        path.join(__dirname, '../../public')
    ))

    app.use(sanitizeData)
    app.use(hpp())
    app.use(rateLimiter)

    return app
}
