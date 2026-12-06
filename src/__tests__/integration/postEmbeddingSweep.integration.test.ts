import { embeddingConfig } from '../../constants/recommendations/embeddings'
import { embedTexts } from '../../lib/recommendations/embeddingClient'
import { countPendingPosts } from '../../models/postEmbeddingModel'
import { sweepPostEmbeddings } from '../../services/postEmbeddingSweepService'
import Prisma from '../../utils/prismaClient'

jest.mock('../../lib/recommendations/embeddingClient')

const { modelId } = embeddingConfig
const vector = Array<number>(embeddingConfig.dimensions).fill(0.1)

const createPost = async (body: string) => {
    const user = await Prisma.user.create({
        data: {
            firstName: 'Sweep',
            lastName: 'Er',
            username: `sweeper${Math.random()}`,
            email: `sweep${Math.random()}@example.com`,
            password: 'hashed',
            profile: { create: {} }
        },
        include: { profile: true }
    })

    return Prisma.post.create({
        data: {
            title: 'Knee',
            body,
            category: 'general',
            authorId: user.profile!.id
        }
    })
}

const chunkCount = (postId: string) =>
    Prisma.postEmbedding.count({ where: { postId } })

describe('sweepPostEmbeddings', () => {
    beforeEach(() => {
        jest.mocked(embedTexts).mockImplementation(
            async (texts) => texts.map(() => vector)
        )
    })

    afterEach(() => {
        jest.resetAllMocks()
    })

    it('embeds a new post once and leaves it alone afterwards', async () => {
        const post = await createPost('Hurts on stairs')

        await sweepPostEmbeddings()
        await sweepPostEmbeddings()

        expect(await chunkCount(post.id)).toBe(1)
        expect(embedTexts).toHaveBeenCalledTimes(1)
        expect(await countPendingPosts(modelId)).toBe(0)
    })

    it('stores several chunks for a long post', async () => {
        const post = await createPost('word '.repeat(1500))

        await sweepPostEmbeddings()

        expect(await chunkCount(post.id)).toBeGreaterThan(1)
    })

    it('re-embeds an edited post and replaces its chunks', async () => {
        const post = await createPost('word '.repeat(1500))

        await sweepPostEmbeddings()
        await Prisma.post.update({
            where: { id: post.id },
            data: { body: 'short now' }
        })
        await sweepPostEmbeddings()

        expect(await chunkCount(post.id)).toBe(1)
    })

    it('does not re-embed a post touched without a text change', async () => {
        const post = await createPost('Hurts on stairs')

        await sweepPostEmbeddings()
        await Prisma.post.update({
            where: { id: post.id },
            data: { views: 5 }
        })
        await sweepPostEmbeddings()

        expect(embedTexts).toHaveBeenCalledTimes(1)
        expect(await countPendingPosts(modelId)).toBe(0)
    })
})
