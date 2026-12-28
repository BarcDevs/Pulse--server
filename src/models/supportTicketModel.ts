import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import {
    SupportTicketStatus
} from '../../prisma/generated/prisma/enums'
import Prisma from '../utils/prismaClient'

type TicketListParams = {
    status?: SupportTicketStatus
    limit: number
    cursor?: string
}

type NewAttachmentParams = {
    filename: string
    contentType: string
    data: Buffer
}

type NewTicketParams = {
    topic: string
    message: string
    senderEmail: string
    userId?: string
    diagnostics?: PrismaTypes.InputJsonObject
    attachment?: NewAttachmentParams
}

type NewReplyParams = {
    ticketId: string
    body: string
    sentByUserId: string
}

// The diagnostics and the screenshot are for support's inbox only, so no
// admin or reader query selects them
const hiddenTicketFields = { diagnostics: true } as const

export const createTicket = ({
    topic,
    message,
    senderEmail,
    userId,
    diagnostics,
    attachment
}: NewTicketParams,
client: PrismaTypes.TransactionClient = Prisma) =>
    client.supportTicket.create({
        data: {
            topic,
            message,
            senderEmail,
            userId,
            ...(diagnostics && { diagnostics }),
            ...(attachment && {
                attachment: {
                    create: {
                        ...attachment,
                        // Prisma types Bytes as a plain ArrayBuffer view, not a Buffer
                        data: new Uint8Array(attachment.data)
                    }
                }
            })
        }
    })

// Takes one extra row so the caller can tell whether another page exists
export const listTickets = ({
    status,
    limit,
    cursor
}: TicketListParams) =>
    Prisma.supportTicket.findMany({
        where: { status },
        omit: hiddenTicketFields,
        orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' }
        ],
        take: limit + 1,
        ...(cursor && {
            cursor: { id: cursor },
            skip: 1
        })
    })

export const ticketIdExists = async (
    id: string
): Promise<boolean> =>
    await Prisma.supportTicket.count({ where: { id } }) > 0

export const getTicketById = (id: string) =>
    Prisma.supportTicket.findUnique({
        where: { id },
        omit: hiddenTicketFields,
        include: {
            replies: {
                orderBy: { sentAt: 'asc' }
            }
        }
    })

export const getTicketForReply = (id: string) =>
    Prisma.supportTicket.findUnique({
        where: { id },
        select: {
            topic: true,
            senderEmail: true,
            status: true
        }
    })

export const addReplyAndMarkAnswered = ({
    ticketId,
    body,
    sentByUserId
}: NewReplyParams) =>
    Prisma.$transaction(async (tx) => {
        await tx.supportTicketReply.create({
            data: {
                ticketId,
                body,
                sentByUserId
            }
        })

        return tx.supportTicket.update({
            where: { id: ticketId },
            data: { status: SupportTicketStatus.ANSWERED },
            omit: hiddenTicketFields
        })
    })

// A ticket never closed has closedAt null. Deleting the row removes the
// sender email and user link with it, so no separate blanking pass is needed
export const deleteTicketsExpiredBefore = (
    closedCutoff: Date,
    openCutoff: Date
) =>
    Prisma.supportTicket.deleteMany({
        where: {
            OR: [
                {
                    status: SupportTicketStatus.CLOSED,
                    closedAt: { lte: closedCutoff }
                },
                {
                    closedAt: null,
                    createdAt: { lte: openCutoff }
                }
            ]
        }
    })

export const markTicketEmailed = (id: string) =>
    Prisma.supportTicket.update({
        where: { id },
        data: { emailedAt: new Date() }
    })

export const findTicketDelivery = (
    id: string,
    client: PrismaTypes.TransactionClient
) =>
    client.supportTicket.findUnique({
        where: { id },
        select: {
            id: true,
            emailedAt: true
        }
    })

export const deleteAttachmentsCreatedBefore = (cutoff: Date) =>
    Prisma.supportTicketAttachment.deleteMany({
        where: { createdAt: { lt: cutoff } }
    })
