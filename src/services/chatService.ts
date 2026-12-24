import {
    CHAT_CONTINUE_TIMEOUT_MS,
    CHAT_DEFAULT_LOCALE,
    CHAT_PROFILE_VALUE_MAX_LENGTH
} from '../constants/chat/chat'
import { CHAT_GUARDRAIL_STATS_PATH } from '../constants/chat/guardrailStats'
import type { ChatCallContext } from '../lib/chat/chatClient'
import { callChat } from '../lib/chat/chatClient'
import { buildCheckinSummary } from '../lib/chat/checkinSummaryBuilder'
import { calculateDateWindows } from '../lib/progressInsights/dateWindowCalculator'
import {
    getUserFirstName,
    getUserShareNotesWithAI
} from '../models/authModel'
import {
    getCheckInsForDateRange,
    getProfileIdForUser
} from '../models/checkInModel'
import { findProfileLocation } from '../models/profileModel'
import type { ChatPageQueryType } from '../schemas/chat/chatQuerySchema'
import type { SendMessageType } from '../schemas/chat/sendMessageSchema'
import type {
    ChatAcceptedType,
    ChatConversationType,
    ChatLocale,
    ChatMessageType,
    ChatPageType
} from '../types/data/ChatType'
import type { GuardrailStats } from '../types/guardrailStats'
import logger from '../utils/logger'

type UpstreamPage<T> = {
    items: T[]
    next_cursor: string | null
}

type UpstreamAccepted = {
    conversation_id: string
    message_id: string
    status: 'accepted'
}

type UpstreamConversation = {
    id: string
    title: string
    updated_at: string
    locale?: ChatLocale
}

type UpstreamMessage = {
    id: string
    role: ChatMessageType['role']
    content: string
    status: ChatMessageType['status']
    created_at: string
    suggestions?: string[] | null
    fallback_used?: boolean
    is_summary?: boolean
}

const toPage = <From, To>(
    page: UpstreamPage<From> | null,
    mapItem: (item: From) => To
): ChatPageType<To> => ({
    items: (page?.items ?? []).map(mapItem),
    nextCursor: page?.next_cursor ?? null
})

// Optional context: when it cannot be built, the chat still works without it
const getCheckinSummary = async (userId: string): Promise<string | null> => {
    try {
        const { currentStart, currentEnd } = calculateDateWindows()
        const [profileId, shareNotesWithAI] = await Promise.all([
            getProfileIdForUser(userId),
            getUserShareNotesWithAI(userId)
        ])

        const checkIns = await getCheckInsForDateRange(
            profileId,
            currentStart,
            currentEnd
        )

        return buildCheckinSummary(checkIns, shareNotesWithAI)
    } catch (error) {
        logger.warn(`Chat check-in summary skipped: ${(error as Error).message}`)

        return null
    }
}

// Only the first name, so the reply uses the right grammatical form (Bar,
// 2026-12-03). The rest of the profile waits for a consent setting.
const getChatProfile = async (
    userId: string
): Promise<{ first_name: string } | null> => {
    try {
        const firstName = await getUserFirstName(userId)

        return firstName
            ? { first_name: firstName.slice(0, CHAT_PROFILE_VALUE_MAX_LENGTH) }
            : null
    } catch (error) {
        logger.warn(`Chat profile skipped: ${(error as Error).message}`)

        return null
    }
}

export const sendMessage = async (
    context: ChatCallContext,
    data: SendMessageType
): Promise<ChatAcceptedType> => {
    const accepted = await callChat<UpstreamAccepted>({
        method: 'POST',
        path: '/messages',
        context,
        body: {
            conversation_id: data.conversationId ?? null,
            content: data.content,
            context: {
                checkin_summary: await getCheckinSummary(context.userId),
                locale: data.locale,
                // Free text as the user wrote it; the chat service decides
                // the country and which hotlines apply (Bar, 2026-11-24)
                location: await findProfileLocation(context.userId),
                profile: await getChatProfile(context.userId)
            }
        }
    }) as UpstreamAccepted

    return {
        conversationId: accepted.conversation_id,
        messageId: accepted.message_id,
        status: accepted.status
    }
}

const toConversation = (
    item: UpstreamConversation
): ChatConversationType => ({
    id: item.id,
    title: item.title,
    updatedAt: item.updated_at,
    locale: item.locale ?? CHAT_DEFAULT_LOCALE
})

export const renameConversation = async (
    context: ChatCallContext,
    conversationId: string,
    title: string
): Promise<ChatConversationType> =>
    toConversation(
        await callChat<UpstreamConversation>({
            method: 'PATCH',
            path: `/conversations/${conversationId}`,
            context,
            body: { title }
        }) as UpstreamConversation
    )

export const continueConversation = async (
    context: ChatCallContext,
    conversationId: string,
    locale: ChatLocale
): Promise<ChatConversationType> =>
    toConversation(
        await callChat<UpstreamConversation>({
            method: 'POST',
            path: `/conversations/${conversationId}/continue`,
            context,
            body: { locale },
            timeoutMs: CHAT_CONTINUE_TIMEOUT_MS
        }) as UpstreamConversation
    )

export const getConversations = async (
    context: ChatCallContext,
    query: ChatPageQueryType
): Promise<ChatPageType<ChatConversationType>> =>
    toPage(
        await callChat<UpstreamPage<UpstreamConversation>>({
            method: 'GET',
            path: '/conversations',
            context,
            query
        }),
        toConversation
    )

export const getMessages = async (
    context: ChatCallContext,
    conversationId: string,
    query: ChatPageQueryType
): Promise<ChatPageType<ChatMessageType>> =>
    toPage(
        await callChat<UpstreamPage<UpstreamMessage>>({
            method: 'GET',
            path: `/conversations/${conversationId}/messages`,
            context,
            query
        }),
        (item) => ({
            id: item.id,
            role: item.role,
            content: item.content,
            status: item.status,
            createdAt: item.created_at,
            fallbackUsed: item.fallback_used ?? false,
            isSummary: item.is_summary ?? false,
            // Optional quick-reply chips; the key stays absent when there are none
            ...(item.suggestions?.length ? { suggestions: item.suggestions } : {})
        })
    )

export const deleteAllChatData = async (userId: string): Promise<void> => {
    await callChat<null>({
        method: 'DELETE',
        path: '/conversations',
        context: { userId, requestId: crypto.randomUUID() }
    })
}

export const deleteConversation = async (
    context: ChatCallContext,
    conversationId: string
): Promise<void> => {
    await callChat<null>({
        method: 'DELETE',
        path: `/conversations/${conversationId}`,
        context
    })
}

// Service-level: no user id, the counts are anonymous
export const getGuardrailStats = async (
    days: number,
    requestId: string
): Promise<GuardrailStats | null> =>
    callChat<GuardrailStats>({
        method: 'GET',
        path: CHAT_GUARDRAIL_STATS_PATH,
        context: { requestId },
        query: { days }
    })
