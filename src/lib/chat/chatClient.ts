import { chatConfig } from '../../../config'
import {
    CHAT_HEADERS,
    CHAT_PASSTHROUGH_STATUSES,
    CHAT_ROUTE_SEGMENT } from '../../constants/chat/chat'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { errorFactory } from '../../errors/factory/ErrorFactory'
import logger from '../../utils/logger'
import { tracedFetch } from '../tracing/tracedFetch'

export type ChatCallContext = {
    userId: string
    requestId: string
    traceparent?: string
    idempotencyKey?: string
}

// A service-level call (for example the model lookup) is not about a user
export type ChatServiceCallContext = Omit<ChatCallContext, 'userId'> & {
    userId?: string
}

type ChatCallOptions = {
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE'
    path: string
    context: ChatServiceCallContext
    query?: Record<string, string | number | undefined>
    body?: unknown
    timeoutMs?: number
}

export const isChatEnabled = (): boolean =>
    chatConfig.url !== '' && chatConfig.apiVersion !== ''

const buildUrl = (
    path: string,
    query: ChatCallOptions['query']
): string => {
    const url = new URL(
        `/api/${chatConfig.apiVersion}${CHAT_ROUTE_SEGMENT}${path}`,
        chatConfig.url
    )

    Object.entries(query ?? {}).forEach(([key, value]) => {
        if (value !== undefined) url.searchParams.set(key, String(value))
    })

    return url.toString()
}

const buildHeaders = (
    context: ChatServiceCallContext,
    hasBody: boolean
): Record<string, string> => ({
    [CHAT_HEADERS.API_KEY]: chatConfig.internalApiKey,
    ...(context.userId
        ? { [CHAT_HEADERS.USER_ID]: context.userId }
        : {}),
    [CHAT_HEADERS.REQUEST_ID]: context.requestId,
    ...(context.traceparent
        ? { [CHAT_HEADERS.TRACEPARENT]: context.traceparent }
        : {}),
    ...(context.idempotencyKey
        ? { [CHAT_HEADERS.IDEMPOTENCY_KEY]: context.idempotencyKey }
        : {}),
    ...(hasBody ? { 'Content-Type': 'application/json' } : {})
})

type UpstreamErrorBody = {
    error?: { code?: string, message?: string }
}

const readErrorBody = async (
    response: Response
): Promise<UpstreamErrorBody> =>
    response.json().catch(() => ({})) as Promise<UpstreamErrorBody>

const isPassthrough = (status: number): boolean =>
    (CHAT_PASSTHROUGH_STATUSES as readonly number[]).includes(status)

const toHttpError = async (
    response: Response,
    requestId: string
) => {
    const body = await readErrorBody(response)
    const message = body.error?.message ?? 'Chat request failed'

    logger.warn(
        `Chat service answered ${response.status} `
        + `code=${body.error?.code} requestId=${requestId}`
    )

    if (response.status === HttpStatusCodes.NOT_FOUND)
        return errorFactory.generic.notFound('Conversation')

    if (response.status === HttpStatusCodes.TOO_MANY_REQUESTS)
        return errorFactory.generic.tooManyRequests(message)

    if (isPassthrough(response.status))
        return errorFactory.validation.generic(message)

    const status = response.status === HttpStatusCodes.SERVICE_UNAVAILABLE
        ? HttpStatusCodes.SERVICE_UNAVAILABLE
        : HttpStatusCodes.BAD_GATEWAY

    return errorFactory.generic.upstreamFailure(
        'Chat is unavailable right now',
        status
    )
}

export const callChat = async <T>(
    options: ChatCallOptions
): Promise<T | null> => {
    if (!isChatEnabled()) {
        throw errorFactory.generic.upstreamFailure(
            'Chat is not enabled',
            HttpStatusCodes.SERVICE_UNAVAILABLE
        )
    }

    const {
        method,
        path,
        context,
        query,
        body,
        timeoutMs = chatConfig.timeoutMs
    } = options

    const response = await tracedFetch(buildUrl(path, query), {
        method,
        headers: buildHeaders(context, body !== undefined),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs)
    }, { name: 'chat request', isInternal: true }).catch((error: Error) => {
        logger.error(
            `Chat service unreachable: ${error.message} `
            + `requestId=${context.requestId}`
        )

        throw errorFactory.generic.upstreamFailure(
            'Chat is unavailable right now',
            HttpStatusCodes.SERVICE_UNAVAILABLE
        )
    })

    if (!response.ok)
        throw await toHttpError(response, context.requestId)

    if (response.status === HttpStatusCodes.NO_CONTENT) return null

    return await response.json() as T
}
