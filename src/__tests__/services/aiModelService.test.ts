import { AiModelChatStatus } from '../../constants/aiModel'
import { callChat, isChatEnabled } from '../../lib/chat/chatClient'
import { buildProviderChain } from '../../services/aiInsightGeneratorService'
import { getAiModels } from '../../services/aiModelService'

jest.mock('../../../config', () => ({
    aiConfig: {
        openaiModel: 'gpt-6.2-sol',
        anthropicModel: 'claude-sonnet-5',
        googleModel: 'gemini-pro',
        googleFreeModel: 'gemini-3.1-flash-lite'
    }
}))
jest.mock('../../lib/chat/chatClient', () => ({
    callChat: jest.fn(),
    isChatEnabled: jest.fn()
}))
jest.mock('../../services/aiInsightGeneratorService', () => ({
    buildProviderChain: jest.fn()
}))
jest.mock('../../utils/logger', () => ({
    __esModule: true,
    default: { warn: jest.fn(), error: jest.fn(), info: jest.fn() }
}))

const chatInfo = {
    primary: { provider: 'openai', model: 'gpt-6.2-sol' },
    fallback: { provider: 'google', model: 'gemini-3.1-flash-lite' }
}

describe('getAiModels', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (buildProviderChain as jest.Mock).mockReturnValue(['openai', 'google']);
        (isChatEnabled as jest.Mock).mockReturnValue(true)
    })

    it('lists the check-in chain with the model of each provider', async () => {
        (callChat as jest.Mock).mockResolvedValue(chatInfo)

        const result = await getAiModels('req-1')

        expect(result.checkIn.chain).toEqual([
            { provider: 'openai', model: 'gpt-6.2-sol' },
            { provider: 'google', model: 'gemini-3.1-flash-lite' }
        ])
    })

    it('adds the chat models when the chat service answers', async () => {
        (callChat as jest.Mock).mockResolvedValue(chatInfo)

        const result = await getAiModels('req-1')

        expect(result.chat).toEqual({
            status: AiModelChatStatus.OK,
            ...chatInfo
        })
        expect(callChat).toHaveBeenCalledWith(expect.objectContaining({
            method: 'GET',
            context: { requestId: 'req-1' }
        }))
    })

    it('reports chat as disabled without calling it', async () => {
        (isChatEnabled as jest.Mock).mockReturnValue(false)

        const result = await getAiModels('req-1')

        expect(result.chat).toEqual({ status: AiModelChatStatus.DISABLED })
        expect(callChat).not.toHaveBeenCalled()
    })

    it('reports chat as unavailable when the call fails', async () => {
        (callChat as jest.Mock).mockRejectedValue(new Error('down'))

        const result = await getAiModels('req-1')

        expect(result.chat).toEqual({ status: AiModelChatStatus.UNAVAILABLE })
    })
})
