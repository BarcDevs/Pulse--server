import type { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime'

import { embeddingConfig } from '../../../constants/recommendations/embeddings'
import { embedTexts } from '../../../lib/recommendations/embeddingClient'

const vector = Array<number>(embeddingConfig.dimensions).fill(0.1)

const clientReturning = (body: unknown) => {
    const send = jest.fn().mockResolvedValue({
        body: new TextEncoder().encode(JSON.stringify(body))
    })

    return {
        send,
        client: { send } as unknown as BedrockRuntimeClient
    }
}

const sentBody = (send: jest.Mock) =>
    JSON.parse(send.mock.calls[0][0].input.body as string)

describe('embedTexts', () => {
    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('returns one vector per text from the configured model', async () => {
        const {
            send,
            client
        } = clientReturning({ embeddings: [vector, vector] })

        const result = await embedTexts(
            ['a', 'ברך'],
            'search_document',
            client
        )

        expect(result).toEqual([vector, vector])
        expect(send.mock.calls[0][0].input.modelId).toBe(embeddingConfig.modelId)
        expect(sentBody(send)).toEqual({
            texts: ['a', 'ברך'],
            input_type: 'search_document'
        })
    })

    it('cuts a long text to the model limit', async () => {
        const {
            send,
            client
        } = clientReturning({ embeddings: [vector] })

        await embedTexts(
            ['x'.repeat(embeddingConfig.maxTextLength + 1)],
            'search_query',
            client
        )

        expect(sentBody(send).texts[0]).toHaveLength(embeddingConfig.maxTextLength)
    })

    it('aborts a call after the timeout', async () => {
        const controller = new AbortController()
        const timeout = jest.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
        const send = jest.fn((
            _command: unknown,
            options: { abortSignal: AbortSignal }
        ) => new Promise((_, reject) => {
            options.abortSignal.addEventListener('abort', () => reject(new Error('aborted')))
        }))

        const call = embedTexts(
            ['a'],
            'search_query',
            { send } as unknown as BedrockRuntimeClient
        )
        controller.abort()

        await expect(call).rejects.toThrow('aborted')
        expect(timeout).toHaveBeenCalledWith(embeddingConfig.timeoutMs)
    })

    it.each([
        ['no embeddings', {}],
        ['a missing vector', { embeddings: [] }],
        ['a wrong size', { embeddings: [[1, 2, 3]] }]
    ])('rejects a reply with %s', async (_, body) => {
        const { client } = clientReturning(body)

        await expect(embedTexts(
            ['a'],
            'search_query',
            client
        )).rejects.toThrow('Unexpected embedding response')
    })
})
