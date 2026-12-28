import { createHash } from 'crypto'
import type { Request, Response } from 'express'

import { CHAT_HEADERS } from '../constants/chat/chat'
import { idempotentOperations } from '../constants/idempotency'
import { errorFactory } from '../errors/factory/ErrorFactory'
import { readClaim } from '../lib/idempotency'
import { successResponse } from '../responses/success'
import type { SupportContactType } from '../schemas/support/supportContactSchema'
import { supportContactSchema } from '../schemas/support/supportContactSchema'
import type { SupportReportType } from '../schemas/support/supportReportSchema'
import { supportReportSchema } from '../schemas/support/supportReportSchema'
import type { SupportTicketQueryType } from '../schemas/support/supportTicketQuerySchema'
import { supportTicketQuerySchema } from '../schemas/support/supportTicketQuerySchema'
import {
    getSupportTicket,
    getSupportTicketForReader,
    listSupportTickets,
    listSupportTicketsForReader,
    sendSupportMessage,
    sendSupportReport
} from '../services/supportService'
import {
    extractUserId,
    validateAndExtract
} from '../utils/controllerHelpers'

export const contactSupport = async (
    req: Request,
    res: Response
) => {
    const validatedData = validateAndExtract<SupportContactType>(
        supportContactSchema,
        req.body
    )

    await sendSupportMessage(
        {
            ...validatedData,
            userId: req.userId
        },
        readClaim(
            req,
            idempotentOperations.contactSupport,
            validatedData
        )
    )

    successResponse(
        res,
        {},
        'Support message sent'
    )
}

// The key is required here, unlike /support/contact, and the payload hash
// covers the screenshot's SHA-256, so one key with another file is a conflict
export const reportProblem = async (
    req: Request,
    res: Response
) => {
    const validatedData = validateAndExtract<SupportReportType>(
        supportReportSchema,
        req.body
    )
    const { file } = req
    const screenshot = file && {
        filename: file.originalname,
        contentType: file.mimetype,
        data: file.buffer
    }
    const claim = readClaim(
        req,
        idempotentOperations.reportProblem,
        {
            ...validatedData,
            screenshotSha256: screenshot && createHash('sha256')
                .update(screenshot.data)
                .digest('hex')
        }
    )

    if (!claim)
        throw errorFactory.validation.generic(
            `${CHAT_HEADERS.IDEMPOTENCY_KEY} header is required`,
            CHAT_HEADERS.IDEMPOTENCY_KEY
        )

    await sendSupportReport(
        {
            ...validatedData,
            userId: extractUserId(req),
            screenshot
        },
        claim
    )

    successResponse(
        res,
        {},
        'Support report sent'
    )
}

export const getSupportTickets = async (
    req: Request,
    res: Response
) => {
    const query = validateAndExtract<SupportTicketQueryType>(
        supportTicketQuerySchema,
        req.query
    )

    successResponse(
        res,
        await listSupportTickets(query),
        'Support tickets fetched'
    )
}

export const getSupportTicketById = async (
    req: Request,
    res: Response
) => {
    const ticket = await getSupportTicket(
        String(req.params.ticketId)
    )

    successResponse(
        res,
        ticket,
        'Support ticket fetched'
    )
}

export const getTicketsForReader = async (
    req: Request,
    res: Response
) => {
    const query = validateAndExtract<SupportTicketQueryType>(
        supportTicketQuerySchema,
        req.query
    )

    successResponse(
        res,
        await listSupportTicketsForReader(query),
        'Support tickets fetched'
    )
}

export const getTicketForReader = async (
    req: Request,
    res: Response
) => {
    const ticket = await getSupportTicketForReader(
        String(req.params.ticketId)
    )

    successResponse(
        res,
        ticket,
        'Support ticket fetched'
    )
}
