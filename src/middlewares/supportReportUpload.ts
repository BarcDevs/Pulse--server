import type {
    NextFunction,
    Request,
    Response
} from 'express'
import multer from 'multer'

import {
    supportDiagnosticsMaxBytes,
    supportReportMaxFields,
    supportReportMaxParts,
    supportScreenshotBaseName,
    supportScreenshotField,
    supportScreenshotMaxBytes,
    supportScreenshotMaxFiles,
    supportScreenshotTypes
} from '../constants/support/supportReport'
import { errorFactory } from '../errors/factory/ErrorFactory'

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: supportScreenshotMaxBytes,
        files: supportScreenshotMaxFiles,
        fieldSize: supportDiagnosticsMaxBytes,
        fields: supportReportMaxFields,
        parts: supportReportMaxParts
    }
}).single(supportScreenshotField)

const diagnosticsTooLarge = () =>
    errorFactory.generic.payloadTooLarge(
        `Diagnostics must be at most ${supportDiagnosticsMaxBytes} bytes`,
        'diagnostics'
    )

const screenshotTooLarge = () =>
    errorFactory.generic.payloadTooLarge(
        `Screenshot must be at most ${supportScreenshotMaxBytes} bytes`,
        supportScreenshotField
    )

const toUploadError = (error: unknown) => {
    if (!(error instanceof multer.MulterError))
        return errorFactory.validation.generic(
            'The upload could not be read',
            'body'
        )

    if (error.code === 'LIMIT_FILE_SIZE')
        return screenshotTooLarge()

    if (error.code === 'LIMIT_FIELD_VALUE')
        return error.field === 'diagnostics'
            ? diagnosticsTooLarge()
            : errorFactory.validation.generic(
                `${error.field ?? 'Field'} is too long`,
                error.field
            )

    if (
        error.code === 'LIMIT_FIELD_COUNT'
        || error.code === 'LIMIT_PART_COUNT'
    )
        return errorFactory.validation.generic(
            'Too many form fields',
            'body'
        )

    return errorFactory.validation.generic(
        `Send at most one ${supportScreenshotField} file`,
        supportScreenshotField
    )
}

const hasBytesAt = (
    buffer: Buffer,
    offset: number,
    bytes: readonly number[]
) => bytes.every((byte, index) => buffer[offset + index] === byte)

const detectScreenshotType = (buffer: Buffer) =>
    supportScreenshotTypes.find(({ signatures }) =>
        signatures.every(({ offset, bytes }) =>
            hasBytesAt(buffer, offset, bytes)))

// Reads the optional screenshot and the text fields of a problem report. The
// type comes from the file's bytes and the stored name is ours, so nothing the
// client claims about the file is kept
export const supportReportUpload = (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    upload(req, res, (error: unknown) => {
        if (error)
            return next(toUploadError(error))

        const diagnostics: unknown = req.body?.diagnostics

        if (
            typeof diagnostics === 'string'
            && Buffer.byteLength(diagnostics) > supportDiagnosticsMaxBytes
        )
            return next(diagnosticsTooLarge())

        const { file } = req

        if (!file)
            return next()

        const type = detectScreenshotType(file.buffer)

        if (!type)
            return next(errorFactory.validation.generic(
                'Screenshot must be a JPEG, PNG or WebP image',
                supportScreenshotField
            ))

        file.mimetype = type.contentType
        file.originalname = `${supportScreenshotBaseName}.${type.extension}`

        return next()
    })
}
