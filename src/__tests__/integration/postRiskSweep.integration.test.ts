import { riskFlagConfig } from '../../constants/recommendations/riskFlag'
import { classifyPosts } from '../../lib/recommendations/riskClassifier'
import { countPendingPosts } from '../../models/postRiskAssessmentModel'
import { sweepPostRisk } from '../../services/postRiskSweepService'
import Prisma from '../../utils/prismaClient'

jest.mock('../../lib/recommendations/riskClassifier')

const { modelId, maxAttempts, retryAfterMs } = riskFlagConfig

const retryCutoff = () => new Date(Date.now() - retryAfterMs)

const createPost = async (body: string) => {
    const user = await Prisma.user.create({
        data: {
            firstName: 'Risk',
            lastName: 'Sweeper',
            username: `risk${Math.random()}`,
            email: `risk${Math.random()}@example.com`,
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

const assessmentOf = (postId: string) =>
    Prisma.postRiskAssessment.findUnique({ where: { postId } })

describe('sweepPostRisk', () => {
    afterEach(() => {
        jest.resetAllMocks()
    })

    it('classifies a new post once and leaves it alone afterwards', async () => {
        const post = await createPost('Hurts on stairs')

        jest.mocked(classifyPosts).mockResolvedValue(new Map([[post.id, false]]))

        await sweepPostRisk()
        await sweepPostRisk()

        expect((await assessmentOf(post.id))?.flagged).toBe(false)
        expect(classifyPosts).toHaveBeenCalledTimes(1)
        expect(await countPendingPosts(modelId, maxAttempts, retryCutoff())).toBe(0)
    })

    it('classifies again after the text changed', async () => {
        const post = await createPost('Hurts on stairs')

        jest.mocked(classifyPosts).mockResolvedValue(new Map([[post.id, false]]))
        await sweepPostRisk()

        await Prisma.post.update({
            where: { id: post.id },
            data: {
                body: 'Changed my mind about everything',
                updatedAt: new Date()
            }
        })
        jest.mocked(classifyPosts).mockResolvedValue(new Map([[post.id, true]]))
        await sweepPostRisk()

        expect((await assessmentOf(post.id))?.flagged).toBe(true)
        expect(classifyPosts).toHaveBeenCalledTimes(2)
    })

    it('does not classify again when only the view count changed', async () => {
        const post = await createPost('Hurts on stairs')

        jest.mocked(classifyPosts).mockResolvedValue(new Map([[post.id, false]]))
        await sweepPostRisk()

        await Prisma.post.update({
            where: { id: post.id },
            data: { views: 5 }
        })
        await sweepPostRisk()

        expect(classifyPosts).toHaveBeenCalledTimes(1)
        expect(await countPendingPosts(modelId, maxAttempts, retryCutoff())).toBe(0)
    })

    it('retries a failing post until it has used its attempts, then stops', async () => {
        const post = await createPost('Hurts on stairs')

        jest.mocked(classifyPosts).mockRejectedValue(new Error('timeout'))

        for (let pass = 0; pass < maxAttempts + 2; pass += 1) {
            await sweepPostRisk()
        }

        expect(classifyPosts).toHaveBeenCalledTimes(maxAttempts)
        expect(await assessmentOf(post.id)).toMatchObject({
            flagged: null,
            attempts: maxAttempts
        })
        expect(await countPendingPosts(modelId, maxAttempts, retryCutoff())).toBe(0)
    })
})
