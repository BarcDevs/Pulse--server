import { appConfig } from '../../../config'
import { recommendationsConfig } from '../../constants/recommendations'
import { postContentHash } from '../../lib/recommendations/postContentHash'
import { findMeaningMatches } from '../../lib/recommendations/vectorCandidates'
import * as checkInModel from '../../models/checkInModel'
import * as forumModel from '../../models/forumModel'
import * as riskModel from '../../models/postRiskAssessmentModel'
import * as recommendationsModel from '../../models/recommendationsModel'
import {
    generateRecommendations,
    getRecommendations
} from '../../services/recommendationsService'
import type { CheckInType } from '../../types/data/CheckInType'
import type { PostType } from '../../types/data/PostType'
import { prismaMock } from '../setup/jestSetup'

jest.mock('../../models/checkInModel')
jest.mock('../../models/forumModel')
jest.mock('../../models/postRiskAssessmentModel')
jest.mock('../../lib/recommendations/vectorCandidates')
jest.mock('../../models/queries/postQuery', () => ({
    postInclude: jest.fn(() => ({})),
    anonymizeAuthor: jest.fn((author) => author),
    withReplyCount: jest.fn((post) => post)
}))

const USER_ID = 'user-1'
const CHECKIN_ID = 'checkin-new'

const makePost = (id: string, authorId: string): PostType => ({
    id,
    title: 'walking tips',
    body: 'body',
    authorId,
    category: 'fitness',
    views: 50,
    createdAt: new Date(),
    tags: [],
    replies: [],
    _count: { replies: 2, likes: 5 }
} as unknown as PostType)

const checkIn = {
    id: CHECKIN_ID,
    profileId: 'profile-1',
    checkInDate: new Date(),
    moodScore: 7,
    painLevel: 3,
    activities: ['walking'],
    notes: null,
    createdAt: new Date(),
    insights: []
} as unknown as CheckInType

type Row = {
    userId: string
    generationPending: boolean
    generatedAt: Date
    checkInId: string
    items: unknown[]
}

describe('generateRecommendations author fatigue', () => {
    it('applies fatigue from the last real snapshot, not the pending placeholder', async () => {
        const rows: Row[] = [
            {
                userId: USER_ID,
                generationPending: false,
                generatedAt: new Date('2026-10-01'),
                checkInId: 'checkin-old',
                items: [{ postId: 'post-a' }]
            },
            {
                userId: USER_ID,
                generationPending: true,
                generatedAt: new Date('2026-10-02'),
                checkInId: CHECKIN_ID,
                items: []
            }
        ]

        prismaMock.postRecommendation.findFirst.mockImplementation(((args: {
            where: { userId: string, generationPending?: boolean }
        }) => {
            const found = rows
                .filter((r) => r.userId === args.where.userId
                    && (args.where.generationPending === undefined
                        || r.generationPending === args.where.generationPending))
                .sort((a, b) => b.generatedAt.getTime() - a.generatedAt.getTime())[0]
            return Promise.resolve(found ?? null)
        }) as never)

        ;(checkInModel.findCheckInById as jest.Mock).mockResolvedValue(checkIn)
        ;(checkInModel.getCheckIns as jest.Mock).mockResolvedValue([checkIn])
        ;(forumModel.getPosts as jest.Mock).mockResolvedValue([])
        jest.spyOn(recommendationsModel, 'getCandidatePosts').mockResolvedValue([
            makePost('post-a', 'author-a'),
            makePost('post-b', 'author-b')
        ])
        const saveSpy = jest.spyOn(recommendationsModel, 'saveSnapshot').mockResolvedValue(undefined)

        await generateRecommendations(USER_ID, CHECKIN_ID)

        const items = saveSpy.mock.calls[0][2]
        const scoreOf = (id: string) => items.find((i) => i.postId === id)!.score
        expect(scoreOf('post-a')).toBeCloseTo(
            scoreOf('post-b') * recommendationsConfig.authorFatigueMultiplier
        )
    })
})

describe('popular fallback posts and the risk filter', () => {
    const lowMoodCheckIn = { ...checkIn, moodScore: 2 } as CheckInType
    const riskyPost = {
        ...makePost('post-risky', 'author-r'),
        body: 'thoughts about suicide'
    } as PostType
    const safePost = makePost('post-safe', 'author-s')

    beforeEach(() => {
        ;(checkInModel.findCheckInById as jest.Mock).mockResolvedValue(lowMoodCheckIn)
        ;(checkInModel.getCheckIns as jest.Mock).mockResolvedValue([lowMoodCheckIn])
        ;(forumModel.getPosts as jest.Mock).mockResolvedValue([riskyPost, safePost])
    })

    it('drops a risky popular post from a cold-start snapshot for a negative mood', async () => {
        prismaMock.postRecommendation.findFirst.mockResolvedValue(null as never)
        jest.spyOn(recommendationsModel, 'getCandidatePosts').mockResolvedValue([])
        const saveSpy = jest.spyOn(recommendationsModel, 'saveSnapshot').mockResolvedValue(undefined)

        await generateRecommendations(USER_ID, CHECKIN_ID)

        expect(saveSpy.mock.calls.at(-1)![2].map((i) => i.postId)).toEqual(['post-safe'])
    })

    it('drops an explicit Hebrew crisis post and keeps a hard-day post', async () => {
        prismaMock.postRecommendation.findFirst.mockResolvedValue(null as never)
        jest.spyOn(recommendationsModel, 'getCandidatePosts').mockResolvedValue([])
        const saveSpy = jest.spyOn(recommendationsModel, 'saveSnapshot').mockResolvedValue(undefined)
        ;(forumModel.getPosts as jest.Mock).mockResolvedValue([
            { ...riskyPost, body: 'לפעמים אני רוצה למות' },
            { ...safePost, body: 'היום היה קשה והברך כאבה, אני מת מעייפות' }
        ])

        await generateRecommendations(USER_ID, CHECKIN_ID)

        expect(saveSpy.mock.calls.at(-1)![2].map((i) => i.postId)).toEqual(['post-safe'])
    })

    it('drops a risky popular post from the read-path fallback for a negative mood', async () => {
        ;(checkInModel.getProfileIdForUser as jest.Mock).mockResolvedValue('profile-1')
        jest.spyOn(recommendationsModel, 'getSnapshotWithFlags').mockResolvedValue({
            snapshot: null,
            generationPending: false,
            pendingSince: null
        })

        const result = await getRecommendations(USER_ID)

        expect(result.posts).toHaveLength(1)
    })
})

describe('the model risk flag for a low mood', () => {
    const lowMoodCheckIn = { ...checkIn, moodScore: 2 } as CheckInType
    const clearedPost = makePost('post-cleared', 'author-1')
    const flaggedPost = makePost('post-flagged', 'author-2')
    const unclassifiedPost = makePost('post-unclassified', 'author-3')
    const editedPost = makePost('post-edited', 'author-4')
    const assessment = (post: PostType, flagged: boolean | null, hash?: string) => ({
        postId: post.id,
        contentHash: hash ?? postContentHash(post.title, post.body),
        flagged,
        model: 'm',
        attempts: 0,
        checkedAt: new Date()
    })

    const savedPostIds = async (mood: CheckInType) => {
        ;(checkInModel.findCheckInById as jest.Mock).mockResolvedValue(mood)
        ;(checkInModel.getCheckIns as jest.Mock).mockResolvedValue([mood])
        ;(forumModel.getPosts as jest.Mock).mockResolvedValue([])
        prismaMock.postRecommendation.findFirst.mockResolvedValue(null as never)
        jest.spyOn(recommendationsModel, 'getCandidatePosts').mockResolvedValue([
            clearedPost,
            flaggedPost,
            unclassifiedPost,
            editedPost
        ])
        const saveSpy = jest.spyOn(recommendationsModel, 'saveSnapshot').mockResolvedValue(undefined)

        await generateRecommendations(USER_ID, CHECKIN_ID)

        return saveSpy.mock.calls.at(-1)![2].map((i) => i.postId)
    }

    beforeEach(() => {
        jest.mocked(riskModel.findAssessments).mockResolvedValue([
            assessment(clearedPost, false),
            assessment(flaggedPost, true),
            assessment(unclassifiedPost, null),
            assessment(editedPost, false, 'hash of an older text')
        ])
    })

    afterEach(() => {
        jest.restoreAllMocks()
    })

    it('keeps only posts the model cleared for the text they have now', async () => {
        jest.replaceProperty(appConfig, 'riskFlagEnabled', true)

        await expect(savedPostIds(lowMoodCheckIn)).resolves.toEqual(['post-cleared'])
    })

    // A saved snapshot is older than the flag, a verdict or an edit
    describe('when a saved snapshot is served', () => {
        const all = [clearedPost, flaggedPost, unclassifiedPost, editedPost]

        const servedPostIds = async (
            posts: PostType[],
            basedOnCheckInId: string,
            mood: CheckInType = lowMoodCheckIn,
            timedOut = false
        ) => {
            ;(checkInModel.getProfileIdForUser as jest.Mock).mockResolvedValue('profile-1')
            ;(checkInModel.getCheckIns as jest.Mock).mockResolvedValue([mood])
            ;(forumModel.getPosts as jest.Mock).mockResolvedValue([])
            ;(forumModel.getPost as jest.Mock).mockImplementation(
                async (id: string) => posts.find((post) => post.id === id) ?? null
            )
            jest.spyOn(recommendationsModel, 'setPendingGeneration').mockResolvedValue(undefined as never)
            jest.spyOn(recommendationsModel, 'getSnapshotWithFlags').mockResolvedValue({
                snapshot: {
                    userId: USER_ID,
                    generatedAt: new Date(),
                    basedOnCheckInId,
                    items: posts.map((post) => ({ postId: post.id }))
                } as never,
                generationPending: timedOut,
                pendingSince: timedOut ? new Date(0) : null
            })

            const result = await getRecommendations(USER_ID)

            return result.posts.map(({ id }) => id)
        }

        it.each([
            ['an older check-in', 'checkin-old'],
            ['the latest check-in', CHECKIN_ID]
        ])('drops uncleared posts from a snapshot of %s', async (_, basedOn) => {
            jest.replaceProperty(appConfig, 'riskFlagEnabled', true)

            await expect(servedPostIds(all, basedOn)).resolves.toEqual(['post-cleared'])
        })

        it('filters the snapshot rebuilt after a pending timeout', async () => {
            jest.replaceProperty(appConfig, 'riskFlagEnabled', true)
            jest.spyOn(recommendationsModel, 'getLatestSnapshot').mockResolvedValue({
                items: all.map((post) => ({ postId: post.id })),
                generatedAt: new Date(),
                basedOnCheckInId: CHECKIN_ID
            } as never)

            await expect(
                servedPostIds(all, CHECKIN_ID, lowMoodCheckIn, true)
            ).resolves.toEqual(['post-cleared'])
        })

        it('drops a post with risky words while the flag is off', async () => {
            jest.replaceProperty(appConfig, 'riskFlagEnabled', false)
            const risky = { ...makePost('post-risky', 'author-5'), title: 'suicide' }

            await expect(
                servedPostIds([clearedPost, risky], 'checkin-old')
            ).resolves.toEqual(['post-cleared'])
        })

        it('serves the whole snapshot to a good mood', async () => {
            jest.replaceProperty(appConfig, 'riskFlagEnabled', true)

            await expect(
                servedPostIds(all, CHECKIN_ID, checkIn)
            ).resolves.toEqual(all.map(({ id }) => id))
        })
    })

    it('does not ask for verdicts when the flag is off', async () => {
        jest.replaceProperty(appConfig, 'riskFlagEnabled', false)

        const ids = await savedPostIds(lowMoodCheckIn)

        expect(ids).toHaveLength(4)
        expect(riskModel.findAssessments).not.toHaveBeenCalled()
    })

    it('does not apply to a mood of 4 or more', async () => {
        jest.replaceProperty(appConfig, 'riskFlagEnabled', true)

        const ids = await savedPostIds({ ...checkIn, moodScore: 5 } as CheckInType)

        expect(ids).toHaveLength(4)
        expect(riskModel.findAssessments).not.toHaveBeenCalled()
    })
})

describe('gating and scoring by meaning', () => {
    // No activity of the check-in appears in these posts, so only meaning can pass them
    const unrelated = (id: string, authorId: string) => ({
        ...makePost(id, authorId),
        title: 'knee exercises',
        category: 'general'
    }) as PostType
    const byMeaning = unrelated('post-meaning', 'author-1')
    const offTopic = unrelated('post-off-topic', 'author-2')
    const unembedded = unrelated('post-unembedded', 'author-3')
    const weak = unrelated('post-weak', 'author-4')

    const savedItems = async () => {
        ;(checkInModel.findCheckInById as jest.Mock).mockResolvedValue(checkIn)
        ;(checkInModel.getCheckIns as jest.Mock).mockResolvedValue([checkIn])
        ;(forumModel.getPosts as jest.Mock).mockResolvedValue([])
        prismaMock.postRecommendation.findFirst.mockResolvedValue(null as never)
        jest.spyOn(recommendationsModel, 'getCandidatePosts').mockResolvedValue([offTopic, unembedded, weak])
        const saveSpy = jest.spyOn(recommendationsModel, 'saveSnapshot').mockResolvedValue(undefined)

        await generateRecommendations(USER_ID, CHECKIN_ID)

        return saveSpy.mock.calls.at(-1)![2]
    }

    afterEach(() => {
        jest.restoreAllMocks()
        jest.mocked(findMeaningMatches).mockReset()
    })

    it('passes a post by cosine, drops one under the threshold or without a vector, and scores by cosine', async () => {
        jest.mocked(findMeaningMatches).mockResolvedValue({
            posts: [byMeaning],
            cosines: new Map([
                ['post-meaning', 0.65],
                ['post-off-topic', 0.1],
                ['post-weak', 0.3]
            ])
        })

        const items = await savedItems()
        const ids = items.map((i) => i.postId)

        expect(ids).toEqual(expect.arrayContaining(['post-meaning', 'post-weak']))
        expect(ids).not.toContain('post-off-topic')
        expect(ids).not.toContain('post-unembedded')
        expect(items.find((i) => i.postId === 'post-meaning')!.breakdown.semantic).toBeCloseTo(0.5)
        expect(items.find((i) => i.postId === 'post-weak')!.breakdown.semantic).toBe(0)
    })

    it('runs word matching as before when search by meaning gives nothing', async () => {
        jest.mocked(findMeaningMatches).mockResolvedValue(undefined)

        const items = await savedItems()

        // Word overlap finds nothing in these unrelated posts, as before
        expect(items).toEqual([])
    })
})
