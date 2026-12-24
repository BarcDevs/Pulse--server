import type { Request, Response } from 'express'

import { HttpStatusCodes } from '../constants/httpStatusCodes'
import type { ChatCallContext } from '../lib/chat/chatClient'
import { successResponse } from '../responses/success'
import type {
    ChatPageQueryType,
    ConversationParamsType
} from '../schemas/chat/chatQuerySchema'
import {
    chatPageQuerySchema,
    conversationParamsSchema
} from '../schemas/chat/chatQuerySchema'
import type { ContinueConversationType } from '../schemas/chat/continueConversationSchema'
import { continueConversationSchema } from '../schemas/chat/continueConversationSchema'
import type { GuardrailStatsQueryType } from '../schemas/chat/guardrailStatsQuerySchema'
import { guardrailStatsQuerySchema } from '../schemas/chat/guardrailStatsQuerySchema'
import { idempotencyKeySchema } from '../schemas/chat/idempotencyKeySchema'
import type { RenameConversationType } from '../schemas/chat/renameConversationSchema'
import { renameConversationSchema } from '../schemas/chat/renameConversationSchema'
import type { SendMessageType } from '../schemas/chat/sendMessageSchema'
import { sendMessageSchema } from '../schemas/chat/sendMessageSchema'
import * as chatService from '../services/chatService'
import {
    extractUserId,
    validateAndExtract
} from '../utils/controllerHelpers'

const buildContext = (req: Request): ChatCallContext => ({
    userId: extractUserId(req),
    requestId: req.requestId ?? crypto.randomUUID(),
    traceparent: req.header('traceparent')
})

// A retry with the same key replays the first answer instead of sending the
// message twice
const buildSendContext = (req: Request): ChatCallContext => ({
    ...buildContext(req),
    idempotencyKey: validateAndExtract<string | undefined>(
        idempotencyKeySchema,
        req.header('Idempotency-Key')
    )
})

export const sendChatMessage = async (
    req: Request,
    res: Response
) => {
    const data = validateAndExtract<SendMessageType>(
        sendMessageSchema,
        req.body
    )

    const accepted = await chatService.sendMessage(
        buildSendContext(req),
        data
    )

    return successResponse(
        res,
        accepted,
        'Message accepted',
        HttpStatusCodes.ACCEPTED
    )
}

export const getChatConversations = async (
    req: Request,
    res: Response
) => {
    const query = validateAndExtract<ChatPageQueryType>(
        chatPageQuerySchema,
        req.query
    )

    const page = await chatService.getConversations(
        buildContext(req),
        query
    )

    return successResponse(
        res,
        page,
        'Conversations found'
    )
}

export const getChatMessages = async (
    req: Request,
    res: Response
) => {
    const { conversationId } = validateAndExtract<ConversationParamsType>(
        conversationParamsSchema,
        req.params
    )
    const query = validateAndExtract<ChatPageQueryType>(
        chatPageQuerySchema,
        req.query
    )

    const page = await chatService.getMessages(
        buildContext(req),
        conversationId,
        query
    )

    return successResponse(
        res,
        page,
        'Messages found'
    )
}

export const renameChatConversation = async (
    req: Request,
    res: Response
) => {
    const { conversationId } = validateAndExtract<ConversationParamsType>(
        conversationParamsSchema,
        req.params
    )
    const { title } = validateAndExtract<RenameConversationType>(
        renameConversationSchema,
        req.body
    )

    const conversation = await chatService.renameConversation(
        buildContext(req),
        conversationId,
        title
    )

    return successResponse(
        res,
        conversation,
        'Conversation renamed'
    )
}

export const continueChatConversation = async (
    req: Request,
    res: Response
) => {
    const { conversationId } = validateAndExtract<ConversationParamsType>(
        conversationParamsSchema,
        req.params
    )
    const { locale } = validateAndExtract<ContinueConversationType>(
        continueConversationSchema,
        req.body
    )

    const conversation = await chatService.continueConversation(
        buildContext(req),
        conversationId,
        locale
    )

    return successResponse(
        res,
        conversation,
        'Conversation continued',
        HttpStatusCodes.CREATED
    )
}

export const deleteChatConversation = async (
    req: Request,
    res: Response
) => {
    const { conversationId } = validateAndExtract<ConversationParamsType>(
        conversationParamsSchema,
        req.params
    )

    await chatService.deleteConversation(
        buildContext(req),
        conversationId
    )

    return successResponse(
        res,
        null,
        'Conversation deleted'
    )
}

export const getGuardrailStatsForReader = async (
    req: Request,
    res: Response
) => {
    const { days } = validateAndExtract<GuardrailStatsQueryType>(
        guardrailStatsQuerySchema,
        req.query
    )

    successResponse(
        res,
        await chatService.getGuardrailStats(
            days,
            req.requestId ?? crypto.randomUUID()
        ),
        'Guardrail stats fetched'
    )
}
