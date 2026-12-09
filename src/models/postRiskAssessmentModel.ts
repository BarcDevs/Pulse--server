import { Prisma as PrismaNamespace } from '../../prisma/generated/prisma/client'
import Prisma from '../utils/prismaClient'

type PendingPost = {
    id: string
    title: string
    body: string
}

// A post is pending when it has no row for the model, it was edited after the
// sweep last looked, or its last tries failed and attempts are left, or it gave
// up before retryCutoff. Ordered by id so a round can continue after the last
// post it saw, even when that post keeps failing
const pendingCondition = (
    model: string,
    maxAttempts: number,
    retryCutoff: Date
) =>
    PrismaNamespace.sql`
    NOT EXISTS (
        SELECT 1 FROM "PostRiskAssessment" a
        WHERE a."postId" = p."id"
            AND a."model" = ${model}
            AND (p."updatedAt" IS NULL OR a."checkedAt" >= p."updatedAt")
            AND (
                a."flagged" IS NOT NULL
                OR (
                    a."attempts" >= ${maxAttempts}
                    AND a."checkedAt" >= ${retryCutoff}
                )
            )
    )`

export const findPendingPosts = (
    model: string,
    maxAttempts: number,
    retryCutoff: Date,
    afterId: string,
    limit: number
) => Prisma.$queryRaw<PendingPost[]>`
    SELECT p."id", p."title", p."body" FROM "Post" p
    WHERE p."id" > ${afterId} AND ${pendingCondition(
        model,
        maxAttempts,
        retryCutoff
    )}
    ORDER BY p."id"
    LIMIT ${limit}`

export const countPendingPosts = async (
    model: string,
    maxAttempts: number,
    retryCutoff: Date
) => {
    const [{ count }] = await Prisma.$queryRaw<{ count: bigint }[]>`
        SELECT COUNT(*) AS count FROM "Post" p
        WHERE ${pendingCondition(
            model,
            maxAttempts,
            retryCutoff
        )}`

    return Number(count)
}

// Posts that used every try on their current text and have no verdict
export const countStuckPosts = (model: string, maxAttempts: number) =>
    Prisma.postRiskAssessment.count({
        where: {
            model,
            flagged: null,
            attempts: { gte: maxAttempts }
        }
    })

export const findAssessments = (postIds: string[]) =>
    Prisma.postRiskAssessment.findMany({
        where: { postId: { in: postIds } },
        select: {
            postId: true,
            contentHash: true,
            flagged: true,
            model: true,
            attempts: true,
            checkedAt: true
        }
    })

export const markChecked = (postId: string) =>
    Prisma.postRiskAssessment.update({
        where: { postId },
        data: { checkedAt: new Date() }
    })

type Assessment = {
    postId: string
    contentHash: string
    flagged: boolean | null
    model: string
    attempts: number
}

export const saveAssessment = ({
    postId,
    ...data
}: Assessment) => Prisma.postRiskAssessment.upsert({
    where: { postId },
    create: {
        postId,
        ...data,
        checkedAt: new Date()
    },
    update: {
        ...data,
        checkedAt: new Date()
    }
})
