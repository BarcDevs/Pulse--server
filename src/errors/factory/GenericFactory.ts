import { ErrorCodes } from '../../constants/errorCodes'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { ConflictError } from '../ConflictError'
import { NotFoundError } from '../NotFoundError'
import { PayloadTooLargeError } from '../PayloadTooLargeError'
import { TooManyRequestsError } from '../TooManyRequestsError'
import { UpstreamError } from '../UpstreamError'

export class GenericFactory {
    static notFound = (object?: string) =>
        new NotFoundError(
            `${object} not found! please check your inputs and try again!`,
            ErrorCodes.NOT_FOUND,
            undefined,
            'Not Found',
            HttpStatusCodes.NOT_FOUND,
            object ? { resource: object } : undefined
        )

    static conflict = (message?: string) =>
        new ConflictError(
            message ?? 'Resource conflict',
            ErrorCodes.CONFLICT
        )

    static payloadTooLarge = (message: string, property?: string) =>
        new PayloadTooLargeError(
            message,
            ErrorCodes.PAYLOAD_TOO_LARGE,
            property
        )

    static tooManyRequests = (message: string) =>
        new TooManyRequestsError(
            message,
            ErrorCodes.TOO_MANY_REQUESTS
        )

    // A dependency answered wrongly (a config or contract bug, not the
    // user's fault) or is down. The message never carries upstream detail.
    static upstreamFailure = (
        message: string,
        statusCode: number = HttpStatusCodes.BAD_GATEWAY
    ) =>
        new UpstreamError(
            message,
            ErrorCodes.UPSTREAM_ERROR,
            statusCode
        )
}
