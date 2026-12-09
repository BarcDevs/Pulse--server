import {
    AI_MODEL_CHAT_PATH,
    AI_MODEL_CHAT_TIMEOUT_MS,
    AiModelChatStatus
} from '../constants/aiModel'
import { callChat, isChatEnabled } from '../lib/chat/chatClient'
import type { AiModelsResponse, ChatModelInfo } from '../types/aiModel'
import logger from '../utils/logger'

import { getModelIdForProvider } from './aiProviders/providerModels'
import { buildProviderChain } from './aiInsightGeneratorService'

const getChatModels = async (
    requestId: string
): Promise<AiModelsResponse['chat']> => {
    if (!isChatEnabled())
        return { status: AiModelChatStatus.DISABLED }

    try {
        const info = await callChat<ChatModelInfo>({
            method: 'GET',
            path: AI_MODEL_CHAT_PATH,
            context: { requestId },
            timeoutMs: AI_MODEL_CHAT_TIMEOUT_MS
        })

        if (!info)
            return { status: AiModelChatStatus.UNAVAILABLE }

        return { status: AiModelChatStatus.OK, ...info }
    } catch (error) {
        logger.warn('Chat model lookup failed', {
            error: error instanceof Error ? error.message : 'Unknown error'
        })

        return { status: AiModelChatStatus.UNAVAILABLE }
    }
}

export const getAiModels = async (
    requestId: string
): Promise<AiModelsResponse> => ({
    checkIn: {
        chain: buildProviderChain().map(provider => ({
            provider,
            model: getModelIdForProvider(provider)
        }))
    },
    chat: await getChatModels(requestId)
})
