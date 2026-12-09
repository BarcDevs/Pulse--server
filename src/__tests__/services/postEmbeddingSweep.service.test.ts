import { embeddingConfig } from '../../constants/recommendations/embeddings'
import { embedTexts } from '../../lib/recommendations/embeddingClient'
import * as model from '../../models/postEmbeddingModel'
import { sweepPostEmbeddings } from '../../services/postEmbeddingSweepService'

jest.mock('../../lib/recommendations/embeddingClient')
jest.mock('../../models/postEmbeddingModel')

const post = (id: string, body = 'body') => ({
    id,
    title: 'title',
    body
})

const vector = Array<number>(embeddingConfig.dimensions).fill(0.1)

describe('sweepPostEmbeddings', () => {
    beforeEach(() => {
        jest.mocked(model.countPendingPosts).mockResolvedValue(2)
        jest.mocked(model.findStoredHash).mockResolvedValue(undefined)
        jest.mocked(embedTexts).mockImplementation(
            async (texts) => texts.map(() => vector)
        )
    })

    afterEach(() => {
        jest.resetAllMocks()
    })

    it('does nothing when no post is pending', async () => {
        jest.mocked(model.countPendingPosts).mockResolvedValue(0)

        await expect(sweepPostEmbeddings()).resolves.toBe(0)
        expect(model.findPendingPosts).not.toHaveBeenCalled()
    })

    it('embeds each pending post and continues after the last id', async () => {
        jest.mocked(model.findPendingPosts)
            .mockResolvedValueOnce([post('a'), post('b')])
            .mockResolvedValueOnce([])

        await expect(sweepPostEmbeddings()).resolves.toBe(2)

        expect(model.findPendingPosts).toHaveBeenNthCalledWith(
            2,
            embeddingConfig.modelId,
            'b',
            expect.any(Number)
        )
        expect(model.replacePostEmbeddings).toHaveBeenCalledTimes(2)
        expect(embedTexts).toHaveBeenCalledWith(
            ['title\nbody'],
            'search_document'
        )
    })

    it('stores one vector per chunk of a long post', async () => {
        jest.mocked(model.findPendingPosts)
            .mockResolvedValueOnce([post('a', 'word '.repeat(1000))])
            .mockResolvedValueOnce([])

        await sweepPostEmbeddings()

        const [, , , vectors] = jest.mocked(model.replacePostEmbeddings)
            .mock.calls[0]

        expect(vectors.length).toBeGreaterThan(1)
    })

    it('only marks a post checked when its text did not change', async () => {
        jest.mocked(model.findPendingPosts)
            .mockResolvedValueOnce([post('a')])
            .mockResolvedValueOnce([])
        jest.mocked(model.findStoredHash).mockImplementation(async () =>
            (await import('node:crypto')).createHash('sha256')
                .update('title\nbody').digest('hex'))

        await sweepPostEmbeddings()

        expect(embedTexts).not.toHaveBeenCalled()
        expect(model.markChecked).toHaveBeenCalledWith(
            'a',
            embeddingConfig.modelId
        )
    })

    it('skips a failing post and still embeds the others', async () => {
        jest.mocked(model.findPendingPosts)
            .mockResolvedValueOnce([post('a'), post('b')])
            .mockResolvedValueOnce([])
        jest.mocked(embedTexts).mockRejectedValueOnce(new Error('timeout'))

        await expect(sweepPostEmbeddings()).resolves.toBe(1)
        expect(model.replacePostEmbeddings).toHaveBeenCalledTimes(1)
    })
})
