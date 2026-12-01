import { HttpStatusCodes } from '../constants/httpStatusCodes'

import { CustomError } from './CustomError'

export class UpstreamError extends CustomError {
    statusCode: number = HttpStatusCodes.BAD_GATEWAY

    statusType = 'Upstream Error'

    code: string

    constructor(
        message: string,
        code: string,
        statusCode?: number
    ) {
        super(message)
        this.code = code
        this.statusCode = statusCode ?? this.statusCode

        Object.setPrototypeOf(this, UpstreamError.prototype)
    }

    serializeErrors() {
        return [
            {
                statusType: this.statusType,
                statusCode: this.statusCode,
                code: this.code,
                params: this.params,
                error: this.message
            }
        ]
    }
}
