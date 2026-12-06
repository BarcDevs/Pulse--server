import Prisma from '../../utils/prismaClient'

const vector = (first: number) =>
    `[${[first, 1 - first, ...Array<number>(1022).fill(0)].join(',')}]`

const createPost = async () => {
    const user = await Prisma.user.create({
        data: {
            firstName: 'Vec',
            lastName: 'Tor',
            username: 'vector',
            email: 'vector@example.com',
            password: 'hashed',
            profile: { create: {} }
        },
        include: { profile: true }
    })

    return Prisma.post.create({
        data: {
            title: 'Knee',
            body: 'Hurts on stairs',
            category: 'general',
            authorId: user.profile!.id
        }
    })
}

const insert = (
    postId: string,
    first: number,
    model = 'test-model',
    chunkIndex = 0
) => Prisma.$executeRaw`
    INSERT INTO "PostEmbedding" ("postId", "model", "chunkIndex", "contentHash", "checkedAt", "embedding")
    VALUES (${postId}, ${model}, ${chunkIndex}, 'hash', now(), ${vector(first)}::vector)`

describe('PostEmbedding', () => {
    it('stores a vector and returns its cosine similarity', async () => {
        const post = await createPost()
        await insert(post.id, 1)

        const [row] = await Prisma.$queryRaw<{ similarity: number }[]>`
            SELECT 1 - ("embedding" <=> ${vector(1)}::vector) AS similarity
            FROM "PostEmbedding" WHERE "postId" = ${post.id}`

        expect(row.similarity).toBeCloseTo(1)
    })

    it('keeps one row per post, model and chunk', async () => {
        const post = await createPost()
        await insert(post.id, 1)
        await insert(post.id, 1, 'other-model')
        await insert(post.id, 1, 'test-model', 1)

        await expect(insert(post.id, 0)).rejects.toThrow()
    })

    it('is removed with its post', async () => {
        const post = await createPost()
        await insert(post.id, 1)

        await Prisma.post.delete({ where: { id: post.id } })

        await expect(Prisma.postEmbedding.count()).resolves.toBe(0)
    })
})
