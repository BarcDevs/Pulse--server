import { embeddingConfig } from '../../constants/recommendations/embeddings'
import { embedTexts } from '../../lib/recommendations/embeddingClient'
import {
    countPendingPosts,
    findCosines,
    findNearestPosts,
    replacePostEmbeddings
} from '../../models/postEmbeddingModel'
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
            data: { body: 'short now', updatedAt: new Date() }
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

describe('findNearestPosts', () => {
    const unit = (index: number) => Array.from(
        { length: embeddingConfig.dimensions },
        (_, i) => i === index ? 1 : 0
    )

    it('orders posts by their best chunk and skips inactive authors', async () => {
        const near = await createPost('near')
        const far = await createPost('far')
        const inactive = await createPost('inactive')

        await replacePostEmbeddings(near.id, modelId, 'h', [unit(5), unit(6)])
        await replacePostEmbeddings(far.id, modelId, 'h', [unit(9)])
        await replacePostEmbeddings(inactive.id, modelId, 'h', [unit(5)])
        await Prisma.user.updateMany({
            where: { profile: { id: inactive.authorId } },
            data: { active: false }
        })

        const found = await findNearestPosts(modelId, unit(6), 50)
        const ids = found.map(({ postId }) => postId)

        expect(ids.indexOf(near.id)).toBeLessThan(ids.indexOf(far.id))
        expect(ids).not.toContain(inactive.id)
        expect(found.find(({ postId }) => postId === near.id)?.cosine).toBeCloseTo(1)
    })
})

describe('findCosines', () => {
    it('gives the best-chunk cosine of the asked posts and skips posts with no vector', async () => {
        const embedded = await createPost('embedded')
        const bare = await createPost('bare')
        const unit = (index: number) => Array.from(
            { length: embeddingConfig.dimensions },
            (_, i) => i === index ? 1 : 0
        )

        await replacePostEmbeddings(embedded.id, modelId, 'h', [unit(1), unit(2)])

        const found = await findCosines(modelId, unit(2), [embedded.id, bare.id])

        expect(found).toHaveLength(1)
        expect(found[0].cosine).toBeCloseTo(1)
    })
})
