import type {
    NextFunction,
    Request,
    Response
} from 'express'

import { isDev } from '../../config'
import { ErrorCodes } from '../constants/errorCodes'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import { CustomError } from '../errors/CustomError'
import { errorFactory } from '../errors/factory/ErrorFactory'
import type { ResponseType } from '../types/responseType'
import { isMalformedJsonBody } from '../utils/isMalformedJsonBody'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

export const errorHandler = (
    err: Error,
    req: Request,
    res: Response,
    _next: NextFunction
) => {
    // Swapped before logging: the parser's message and body echo the request
    const error = isMalformedJsonBody(err)
        ? errorFactory.validation.generic('Invalid JSON body', 'body')
        : err

    const logMeta = {
        ...toLoggableError(error),
        method: req.method,
        // Path only: query strings can carry secrets (OAuth code/state)
        route: req.path
    }

    if (error instanceof CustomError) {
        logger.warn(
            'App error',
            logMeta
        )
        const errorType = error.serializeErrors()
        const response: ResponseType<typeof errorType> = {
            message: error.message,
            error: errorType
        }
        return res.status(error.statusCode).json(response)
    }

    logger.error(
        'Unhandled error caught',
        logMeta
    )

    const response: ResponseType<{
        statusType: string
        statusCode: number
        code: string
        error: string
    }[]> = {
        message: 'Something went wrong',
        error: [
            {
                statusType: 'Internal Server Error',
                statusCode: HttpStatusCodes.INTERNAL_SERVER_ERROR,
                code: ErrorCodes.INTERNAL_ERROR,
                error: isDev ? error.message : 'Internal server error'
            }
        ]
    }

    return res
        .status(HttpStatusCodes.INTERNAL_SERVER_ERROR)
        .json(response)
}