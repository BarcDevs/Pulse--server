import { Prisma as PrismaNamespace } from '../../prisma/generated/prisma/client'
import Prisma from '../utils/prismaClient'

type PendingPost = {
    id: string
    title: string
    body: string
}

// A post is pending when it has no vector for the model, or it was edited
// after the sweep last looked at it. Ordered by id so a round can continue
// after the last post it saw, even when that post keeps failing
const pendingCondition = (model: string) => PrismaNamespace.sql`
    NOT EXISTS (
        SELECT 1 FROM "PostEmbedding" e
        WHERE e."postId" = p."id"
            AND e."model" = ${model}
            AND e."chunkIndex" = 0
            AND (p."updatedAt" IS NULL OR e."checkedAt" >= p."updatedAt")
    )`

export const findPendingPosts = (
    model: string,
    afterId: string,
    limit: number
) => Prisma.$queryRaw<PendingPost[]>`
    SELECT p."id", p."title", p."body" FROM "Post" p
    WHERE p."id" > ${afterId} AND ${pendingCondition(model)}
    ORDER BY p."id"
    LIMIT ${limit}`

export const countPendingPosts = async (model: string) => {
    const [{ count }] = await Prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) AS count FROM "Post" p
        WHERE ${pendingCondition(model)}`

    return Number(count)
}

export const findStoredHash = async (
    postId: string,
    model: string
) => {
    const row = await Prisma.postEmbedding.findFirst({
        where: {
            postId,
            model,
            chunkIndex: 0
        },
        select: { contentHash: true }
    })

    return row?.contentHash
}

export const markChecked = (postId: string, model: string) =>
    Prisma.postEmbedding.updateMany({
        where: {
            postId,
            model
        },
        data: { checkedAt: new Date() }
    })

const vectorLiteral = (vector: number[]) => `[${vector.join(',')}]`

// Swaps all chunks of the post at once, so a post never has chunks of two
// versions of its text
export const replacePostEmbeddings = (
    postId: string,
    model: string,
    contentHash: string,
    vectors: number[][]
) =>
    Prisma.$transaction([
        Prisma.postEmbedding.deleteMany({
            where: {
                postId,
                model
            }
        }),
        ...vectors.map((vector, chunkIndex) => Prisma.$executeRaw`
            INSERT INTO "PostEmbedding"
                ("postId", "model", "chunkIndex", "contentHash", "checkedAt", "embedding")
            VALUES (${postId}, ${model}, ${chunkIndex}, ${contentHash}, now(),
                ${vectorLiteral(vector)}::vector)`)
    ])

type NearPost = {
    postId: string
    cosine: number
}

// The posts of active authors closest to the query vector, each by its best
// chunk. Cosine similarity is 1 minus pgvector's cosine distance
export const findNearestPosts = (
    model: string,
    queryVector: number[],
    limit: number
) => Prisma.$queryRaw<NearPost[]>`
    SELECT e."postId", 1 - MIN(e."embedding" <=> ${vectorLiteral(queryVector)}::vector) AS cosine
    FROM "PostEmbedding" e
    JOIN "Post" p ON p."id" = e."postId"
    JOIN "Profile" pr ON pr."id" = p."authorId"
    JOIN "User" u ON u."id" = pr."userId"
    WHERE e."model" = ${model} AND u."active" = true
    GROUP BY e."postId"
    ORDER BY MIN(e."embedding" <=> ${vectorLiteral(queryVector)}::vector)
    LIMIT ${limit}`

// Cosine similarity of the given posts to the query vector, each by its best
// chunk. A post with no vector is missing from the result
export const findCosines = (
    model: string,
    queryVector: number[],
    postIds: string[]
) => Prisma.$queryRaw<NearPost[]>`
    SELECT e."postId", 1 - MIN(e."embedding" <=> ${vectorLiteral(queryVector)}::vector) AS cosine
    FROM "PostEmbedding" e
    WHERE e."model" = ${model} AND e."postId" = ANY(${postIds})
    GROUP BY e."postId"`
