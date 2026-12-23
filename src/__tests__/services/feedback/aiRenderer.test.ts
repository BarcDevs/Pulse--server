import { createProvider } from '../../../services/aiProviders/ProviderFactory'
import { renderWithAI } from '../../../services/feedback/aiRenderer'
import type {
    InterventionContext,
    InterventionIntent,
    InterventionMode
} from '../../../types/feedback'

jest.mock('../../../services/aiProviders/ProviderFactory')

const context: InterventionContext = {
    recentCheckIns: [],
    trend: {
        direction: 'stable',
        duration: 1,
        gapDays: 0
    },
    highlights: []
}

const render = (
    reply: Record<string, unknown>,
    mode: InterventionMode = 'FULL'
) => {
    jest.mocked(createProvider).mockReturnValue({
        generateContent: jest.fn().mockResolvedValue({
            content: JSON.stringify(reply)
        })
    } as unknown as ReturnType<typeof createProvider>)

    const intent: InterventionIntent = {
        primaryReason: 'LOW_MOOD',
        severity: 'high',
        mode,
        trendDuration: 1
    }

    return renderWithAI(intent, context, 'en')
}

const validReply = {
    acknowledge: 'Today looks hard.',
    normalize: 'Hard days happen.',
    suggest: 'Try a short walk.'
}

describe('AI feedback renderer', () => {
    it('returns the parts of a valid reply', async () => {
        await expect(render(validReply)).resolves.toEqual(validReply)
    })

    it.each([
        [
            'acknowledge is an object',
            {
                acknowledge: {
                    text: 'a'
                }
            }
        ],
        ['acknowledge is an array', { acknowledge: ['a'] }],
        ['normalize is a number', { normalize: 5 }],
        ['acknowledge is whitespace only', { acknowledge: '   ' }],
        ['normalize is empty', { normalize: '' }],
        ['normalize is missing', { normalize: undefined }]
    ])('returns null when %s', async (_, override) => {
        await expect(render({ ...validReply, ...override })).resolves.toBeNull()
    })

    it('drops a non-string suggest and keeps the message', async () => {
        const result = await render({
            ...validReply,
            suggest: {
                text: 'a'
            }
        })

        expect(result).toEqual({
            acknowledge: validReply.acknowledge,
            normalize: validReply.normalize
        })
    })

    it('ignores suggest outside FULL mode', async () => {
        const result = await render(validReply, 'SOFT')

        expect(result).toEqual({
            acknowledge: validReply.acknowledge,
            normalize: validReply.normalize
        })
    })
})
