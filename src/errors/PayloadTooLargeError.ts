import { HttpStatusCodes } from '../constants/httpStatusCodes'

import { CustomError } from './CustomError'

export class PayloadTooLargeError extends CustomError {
    statusCode = HttpStatusCodes.PAYLOAD_TOO_LARGE

    statusType = 'Payload Too Large'

    code: string

    constructor(
        message: string,
        code: string,
        private property?: string,
        params?: Record<string, string>
    ) {
        super(message, params)
        this.code = code

        Object.setPrototypeOf(
            this,
            PayloadTooLargeError.prototype
        )
    }

    serializeErrors() {
        return [
            {
                statusType: this.statusType,
                statusCode: this.statusCode,
                code: this.code,
                params: this.params,
                error: this.message,
                property: this.property
            }
        ]
    }
}