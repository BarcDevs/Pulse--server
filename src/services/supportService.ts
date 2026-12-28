import { emailConfig } from '../../config'
import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import { SupportTicketStatus } from '../../prisma/generated/prisma/enums'
import { ErrorCodes } from '../constants/errorCodes'
import {
    supportDiagnosticsContentType,
    supportDiagnosticsFilename,
    supportReportTopic
} from '../constants/support/supportReport'
import {
    supportReplyEmailSubjectPrefix,
    supportTicketListDefaultLimit
} from '../constants/support/supportTickets'
import { errorFactory } from '../errors/factory/ErrorFactory'
import { ValidationError } from '../errors/ValidationError'
import { createOnce } from '../lib/idempotency'
import { scrubDiagnostics } from '../lib/scrubDiagnostics'
import {
    toReaderTicket,
    toReaderTicketDetail
} from '../lib/supportTicketReader'
import {
    addReplyAndMarkAnswered,
    createTicket,
    findTicketDelivery,
    getTicketById,
    getTicketForReply,
    listTickets,
    markTicketEmailed,
    ticketIdExists
} from '../models/supportTicketModel'
import type { SupportContactType } from '../schemas/support/supportContactSchema'
import type { SupportReportType } from '../schemas/support/supportReportSchema'
import type { SupportTicketQueryType } from '../schemas/support/supportTicketQuerySchema'
import type { IdempotencyClaim } from '../types/data/IdempotencyType'
import type { EmailAttachment } from '../types/emailAttachment'
import { sendEmail } from '../utils/emailSender'
import logger from '../utils/logger'
import Prisma from '../utils/prismaClient'

import { getUser } from './authService'

type SendSupportMessageParams = SupportContactType & {
    userId?: string
}

type SupportScreenshot = {
    filename: string
    contentType: string
    data: Buffer
}

type SendSupportReportParams = SupportReportType & {
    userId: string
    screenshot?: SupportScreenshot
}

type RecordTicketReplyParams = {
    ticketId: string
    adminId: string
    body: string
}

type TicketDelivery = {
    id: string
    emailedAt: Date | null
}

const createKeyedTicket = (
    ticket: Parameters<typeof createTicket>[0],
    claim: IdempotencyClaim
) =>
    Prisma.$transaction((tx: PrismaTypes.TransactionClient) =>
        createOnce<TicketDelivery>(claim, tx, {
            create: () => createTicket(ticket, tx),
            idOf: ({ id }) => id,
            load: (id) => findTicketDelivery(id, tx)
        }))

// The ticket is stored before the email, so a failed email keeps the
// message. Logs carry the ticket id only: never the email or the message
const deliverToSupport = async (
    ticketId: string,
    send: () => Promise<void>
): Promise<void> => {
    try {
        await send()
        await markTicketEmailed(ticketId)
    } catch (error) {
        logger.error(`Support email failed, ticket ${ticketId} kept`)
        throw error
    }
}

export const sendSupportMessage = async ({
    topic,
    message,
    email,
    userId
}: SendSupportMessageParams,
claim?: IdempotencyClaim): Promise<void> => {
    const user = userId
        ? await getUser('id', userId)
        : null
    const senderEmail = user?.email ?? email

    if (!senderEmail)
        throw new ValidationError('Email is required', ErrorCodes.VALIDATION_GENERIC, 'email')

    const newTicket = {
        topic,
        message,
        senderEmail,
        userId: user?.id
    }
    const { resource: ticket, replayed } = claim
        ? await createKeyedTicket(newTicket, claim)
        : { resource: await createTicket(newTicket), replayed: false }

    // A repeat sends only what the first request failed to send
    if (replayed && ticket.emailedAt) return

    const text = [
        `Ticket: ${ticket.id}`,
        `Topic: ${topic}`,
        `From: ${senderEmail}`,
        `Signed in: ${user ? `yes (user id: ${user.id})` : 'no'}`,
        '',
        message
    ].join('\n')

    await deliverToSupport(ticket.id, () =>
        sendEmail(
            emailConfig.supportEmail,
            `[Pulse support] ${topic}`,
            text,
            undefined,
            senderEmail
        ))
}

// The page, viewport and locale travel with the diagnostics, scrubbed like
// them. Undefined when the client sent none of it
const toReportDetails = ({
    pagePath,
    viewport,
    locale,
    diagnostics
}: Pick<
    SupportReportType,
    | 'pagePath'
    | 'viewport'
    | 'locale'
    | 'diagnostics'
>) => {
    const details = {
        ...(pagePath && { pagePath }),
        ...(viewport && { viewport }),
        ...(locale && { locale }),
        ...(diagnostics && { diagnostics })
    }

    return Object.keys(details).length > 0
        ? scrubDiagnostics(details) as PrismaTypes.InputJsonObject
        : undefined
}

// Same order as a contact message: the ticket (with its screenshot) is stored
// before the email. A repeat with the same Idempotency-Key returns the first
// ticket and emails only if the first email failed
export const sendSupportReport = async ({
    userId,
    message,
    screenshot,
    ...context
}: SendSupportReportParams,
claim: IdempotencyClaim): Promise<void> => {
    const user = await getUser('id', userId)

    if (!user)
        throw errorFactory.auth.unauthorized()

    const details = toReportDetails(context)
    const { resource: ticket, replayed } = await createKeyedTicket(
        {
            topic: supportReportTopic,
            message,
            senderEmail: user.email,
            userId: user.id,
            diagnostics: details,
            attachment: screenshot
        },
        claim
    )

    if (
        replayed
        && ticket.emailedAt
    )
        return

    const attachments: EmailAttachment[] = [
        ...(screenshot
            ? [{
                filename: screenshot.filename,
                content: screenshot.data,
                contentType: screenshot.contentType
            }]
            : []),
        ...(details
            ? [{
                filename: supportDiagnosticsFilename,
                content: JSON.stringify(details, null, 2),
                contentType: supportDiagnosticsContentType
            }]
            : [])
    ]
    const text = [
        `Ticket: ${ticket.id}`,
        `Topic: ${supportReportTopic}`,
        `From: ${user.email}`,
        `User id: ${user.id}`,
        '',
        message
    ].join('\n')

    await deliverToSupport(ticket.id, () =>
        sendEmail(
            emailConfig.supportEmail,
            `[Pulse support] ${supportReportTopic}`,
            text,
            undefined,
            user.email,
            attachments
        ))
}

// No route yet: the future admin app calls this. Emails the sender first, so
// a failed email leaves the ticket unchanged and the reply unrecorded
export const recordTicketReply = async ({
    ticketId,
    adminId,
    body
}: RecordTicketReplyParams): Promise<void> => {
    const ticket = await getTicketForReply(ticketId)

    if (!ticket)
        throw errorFactory.generic.notFound('Ticket')

    if (ticket.status === SupportTicketStatus.CLOSED)
        throw errorFactory.generic.conflict('Ticket is closed')

    await sendEmail(
        ticket.senderEmail,
        `${supportReplyEmailSubjectPrefix} ${ticket.topic}`,
        body,
        undefined,
        emailConfig.supportEmail
    )

    await addReplyAndMarkAnswered({
        ticketId,
        body,
        sentByUserId: adminId
    })
}

const toCursorPage = <T extends { id: string },>(
    rows: T[],
    limit: number
) => {
    const items = rows.slice(0, limit)

    return {
        items,
        nextCursor: rows.length > limit
            ? items.at(-1)?.id ?? null
            : null
    }
}

export const listSupportTickets = async ({
    status,
    limit = supportTicketListDefaultLimit,
    cursor
}: SupportTicketQueryType) => {
    const rows = await listTickets({
        status,
        limit,
        cursor
    })

    if (
        cursor
        && rows.length === 0
        && !await ticketIdExists(cursor)
    )
        throw errorFactory.generic.notFound('Cursor')

    return toCursorPage(rows, limit)
}

export const listSupportTicketsForReader = async (
    query: SupportTicketQueryType
) => {
    const { items, nextCursor } = await listSupportTickets(query)

    return {
        items: items.map(toReaderTicket),
        nextCursor
    }
}

export const getSupportTicket = async (id: string) => {
    const ticket = await getTicketById(id)

    if (!ticket)
        throw errorFactory.generic.notFound('Ticket')

    return ticket
}

export const getSupportTicketForReader = async (id: string) =>
    toReaderTicketDetail(await getSupportTicket(id))
