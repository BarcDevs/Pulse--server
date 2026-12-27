import { riskFlagConfig } from '../../constants/recommendations/riskFlag'
import { postContentHash } from '../../lib/recommendations/postContentHash'
import { classifyPosts } from '../../lib/recommendations/riskClassifier'
import * as model from '../../models/postRiskAssessmentModel'
import { hasPaidGoogleKey } from '../../services/aiProviders/ProviderFactory'
import { sweepPostRisk } from '../../services/postRiskSweepService'
import logger from '../../utils/logger'

jest.mock('../../lib/recommendations/riskClassifier')
jest.mock('../../models/postRiskAssessmentModel')
jest.mock('../../utils/logger')
jest.mock('../../services/aiProviders/ProviderFactory')

const { modelId, maxAttempts, retryAfterMs } = riskFlagConfig

const post = (id: string) => ({
    id,
    title: 'title',
    body: `body ${id}`
})

const stored = (
    id: string,
    fields: Partial<Awaited<ReturnType<typeof model.findAssessments>>[number]>
) => ({
    postId: id,
    contentHash: postContentHash('title', `body ${id}`),
    flagged: false,
    model: modelId,
    attempts: 0,
    checkedAt: new Date(),
    ...fields
})

const onePendingRound = (...posts: ReturnType<typeof post>[]) => {
    jest.mocked(model.countPendingPosts).mockResolvedValue(posts.length)
    jest.mocked(model.findPendingPosts)
        .mockResolvedValueOnce(posts)
        .mockResolvedValueOnce([])
}

describe('sweepPostRisk', () => {
    beforeEach(() => {
        jest.mocked(model.findAssessments).mockResolvedValue([])
        jest.mocked(hasPaidGoogleKey).mockReturnValue(true)
    })

    afterEach(() => {
        jest.resetAllMocks()
    })

    it('does nothing when no post is pending', async () => {
        jest.mocked(model.countPendingPosts).mockResolvedValue(0)

        await expect(sweepPostRisk()).resolves.toBe(0)
        expect(model.findPendingPosts).not.toHaveBeenCalled()
    })

    it('saves a verdict per post from one model call', async () => {
        onePendingRound(post('a'), post('b'))
        jest.mocked(classifyPosts).mockResolvedValue(
            new Map([['a', true], ['b', false]])
        )

        await expect(sweepPostRisk()).resolves.toBe(2)

        expect(classifyPosts).toHaveBeenCalledTimes(1)
        expect(model.saveAssessment).toHaveBeenCalledWith({
            postId: 'a',
            contentHash: postContentHash('title', 'body a'),
            flagged: true,
            model: modelId,
            attempts: 0
        })
        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                postId: 'b',
                flagged: false
            })
        )
    })

    it('splits long posts into calls of at most batchMaxChars', async () => {
        const long = (id: string) => ({
            ...post(id),
            body: 'x'.repeat(riskFlagConfig.batchMaxChars * 0.4)
        })
        const huge = {
            ...post('d'),
            body: 'x'.repeat(riskFlagConfig.batchMaxChars * 2)
        }
        onePendingRound(long('a'), long('b'), long('c'), huge)
        jest.mocked(classifyPosts).mockImplementation(
            async (posts) => new Map(posts.map(({ id }) => [id, false]))
        )

        await expect(sweepPostRisk()).resolves.toBe(4)

        expect(
            jest.mocked(classifyPosts).mock.calls.map(
                ([posts]) => posts.map(({ id }) => id)
            )
        ).toEqual([['a', 'b'], ['c'], ['d']])
    })

    it('keeps the verdicts of the other calls when one call fails', async () => {
        const full = (id: string) => ({
            ...post(id),
            body: 'x'.repeat(riskFlagConfig.batchMaxChars)
        })
        onePendingRound(full('a'), full('b'))
        jest.mocked(classifyPosts)
            .mockRejectedValueOnce(new Error('timeout'))
            .mockResolvedValueOnce(new Map([['b', false]]))

        await expect(sweepPostRisk()).resolves.toBe(1)

        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                postId: 'a',
                flagged: null,
                attempts: 1
            })
        )
        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                postId: 'b',
                flagged: false
            })
        )
    })

    it('only moves checkedAt for a post whose text already has a verdict', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([stored('a', {})])

        await sweepPostRisk()

        expect(model.markChecked).toHaveBeenCalledWith('a')
        expect(classifyPosts).not.toHaveBeenCalled()
    })

    it('counts a failed call as a try for every post of the round', async () => {
        onePendingRound(post('a'), post('b'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('b', {
                flagged: null,
                attempts: 2
            })
        ])
        jest.mocked(classifyPosts).mockRejectedValue(new Error('timeout'))

        await expect(sweepPostRisk()).resolves.toBe(0)

        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                postId: 'a',
                flagged: null,
                attempts: 1
            })
        )
        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({
                postId: 'b',
                flagged: null,
                attempts: 3
            })
        )
    })

    it('starts counting again when the text changed', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('a', {
                contentHash: 'older text',
                flagged: null,
                attempts: maxAttempts
            })
        ])
        jest.mocked(classifyPosts).mockResolvedValue(new Map())

        await sweepPostRisk()

        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({ attempts: 1 })
        )
    })

    it('alerts when the last attempt fails', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('a', {
                flagged: null,
                attempts: maxAttempts - 1
            })
        ])
        jest.mocked(classifyPosts).mockResolvedValue(new Map())

        await sweepPostRisk()

        expect(logger.error).toHaveBeenCalledWith(
            expect.stringContaining('gave up on post a')
        )
    })

    it('does not try again a post that used all attempts on this text', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('a', {
                flagged: null,
                attempts: maxAttempts
            })
        ])

        await sweepPostRisk()

        expect(classifyPosts).not.toHaveBeenCalled()
        expect(model.markChecked).toHaveBeenCalledWith('a')
    })

    it('tries a post again once the wait after giving up is over', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('a', {
                flagged: null,
                attempts: maxAttempts,
                checkedAt: new Date(Date.now() - retryAfterMs - 1000)
            })
        ])
        jest.mocked(classifyPosts).mockResolvedValue(new Map([['a', true]]))

        await sweepPostRisk()

        expect(classifyPosts).toHaveBeenCalled()
        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({ flagged: true, attempts: 0 })
        )
    })

    it('counts from one again when a retry after the wait fails', async () => {
        onePendingRound(post('a'))
        jest.mocked(model.findAssessments).mockResolvedValue([
            stored('a', {
                flagged: null,
                attempts: maxAttempts,
                checkedAt: new Date(Date.now() - retryAfterMs - 1000)
            })
        ])
        jest.mocked(classifyPosts).mockResolvedValue(new Map())

        await sweepPostRisk()

        expect(model.saveAssessment).toHaveBeenCalledWith(
            expect.objectContaining({ attempts: 1 })
        )
    })

    it('alerts with the number of posts stuck without a verdict', async () => {
        jest.mocked(model.countStuckPosts).mockResolvedValue(3)
        jest.mocked(model.countPendingPosts).mockResolvedValue(0)

        await sweepPostRisk()

        expect(logger.error).toHaveBeenCalledWith(
            expect.stringContaining('3 posts unclassified')
        )
    })

    it('does not send posts to Google without a paid key in production', async () => {
        jest.mocked(hasPaidGoogleKey).mockReturnValue(false)

        await expect(sweepPostRisk()).resolves.toBe(0)

        expect(classifyPosts).not.toHaveBeenCalled()
        expect(model.countPendingPosts).not.toHaveBeenCalled()
        expect(logger.error).toHaveBeenCalledWith(
            expect.stringContaining('paid GOOGLE_AI_API_KEY')
        )
    })
})
