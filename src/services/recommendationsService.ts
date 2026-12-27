import { appConfig } from '../../config'
import {
    highRiskTags,
    recommendationsConfig as recConfig
} from '../constants/recommendations'
import { dayInMs } from '../constants/time'
import { selectDiversePosts } from '../lib/recommendations/diversitySelector'
import { buildCheckInState } from '../lib/recommendations/inputModeling'
import { postContentHash } from '../lib/recommendations/postContentHash'
import {
    adaptWeights,
    computeConditionMatch,
    computeMeaningScore,
    computeSemanticSimilarity,
    scorePost
} from '../lib/recommendations/scoring'
import { findMeaningMatches } from '../lib/recommendations/vectorCandidates'
import * as checkInModel from '../models/checkInModel'
import * as forumModel from '../models/forumModel'
import { findAssessments } from '../models/postRiskAssessmentModel'
import * as recommendationsModel from '../models/recommendationsModel'
import type { CheckInType } from '../types/data/CheckInType'
import type { PostType } from '../types/data/PostType'
import type {
    RecommendationResponseItem,
    RecommendationsResponse
} from '../types/data/RecommendationResponseType'
import type {
    CheckInState,
    PostRecommendationItem,
    RecommendationSnapshot
} from '../types/data/RecommendationType'
import { PostFilter } from '../types/query'
import type { WriteGuard } from '../types/writeGuard'
import { alwaysWrite } from '../types/writeGuard'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

const generateAction = (
    post: PostType
): Pick<RecommendationResponseItem, 'actionKey' | 'actionParams'> => {
    if (post.title.endsWith('?'))
        return { actionKey: 'recommendations.action.askedQuestion' }

    if (post.category === 'sharedProgress')
        return { actionKey: 'recommendations.action.sharedProgress' }

    if (post.category) {
        return {
            actionKey: 'recommendations.action.postedAbout',
            actionParams: { category: post.category }
        }
    }
    return { actionKey: 'recommendations.action.sharedPost' }
}

const mapPostToRecommendation = (post: PostType): RecommendationResponseItem => ({
    id: post.id,
    userId: post.author?.user?.id ?? '',
    username: post.author?.user?.username ?? '',
    firstName: post.author?.user?.firstName ?? '',
    lastName: post.author?.user?.lastName ?? '',
    ...generateAction(post),
    timestamp: post.createdAt.toISOString()
})

// With cosines (search by meaning ran) a post passes by meaning; without them
// by word overlap, as before. A post with no vector passes only by condition
const filterByGating = (
    candidates: PostType[],
    state: CheckInState,
    cosines?: Map<string, number>
): PostType[] => {
    return candidates.filter((post) => {
        const condMatch = computeConditionMatch(
            state.keyIssueTags,
            post
        )

        if (cosines) {
            return condMatch > 0
                || (cosines.get(post.id) ?? -1) >= recConfig.meaningThreshold
        }

        const semanticMatch = computeSemanticSimilarity(
            state.keyIssueTags,
            post
        )

        return (
            condMatch > 0
            || semanticMatch > recConfig.semanticGatingThreshold
        )
    })
}

const applyEmotionalFiltering = (
    candidates: PostType[],
    emotionalState: string
): PostType[] => {
    if (emotionalState !== 'negative') return candidates

    return candidates.filter((post) => {
        const text = (
            post.title + ' ' + post.body
        ).toLowerCase()
        const tagNames = (post.tags || [])
            .map((tag) => tag.label.en.toLowerCase())
            .join(' ')

        const fullText = text + ' ' + tagNames

        for (const tag of highRiskTags) {
            if (fullText.includes(tag)) return false
        }

        return true
    })
}

// With the risk flag on, a post is shown to a low mood only when the model
// cleared the text it has now: flagged, unclassified and edited-since posts go
const dropUnclearedPosts = async (
    posts: PostType[]
): Promise<PostType[]> => {
    if (!appConfig.riskFlagEnabled || !posts.length) return posts

    const assessments = new Map(
        (await findAssessments(posts.map(({ id }) => id)))
            .map((row) => [row.postId, row])
    )

    return posts.filter((post) => {
        const assessment = assessments.get(post.id)

        return assessment?.flagged === false
            && assessment.contentHash === postContentHash(post.title, post.body)
    })
}

// Every candidate source goes through here, popular fallbacks included
const filterForMood = async (
    posts: PostType[],
    checkIn?: CheckInType
): Promise<PostType[]> => {
    if (!checkIn || checkIn.moodScore > 5) return posts

    const { emotionalState } = buildCheckInState(checkIn)
    const kept = applyEmotionalFiltering(posts, emotionalState)

    return emotionalState === 'negative'
        ? dropUnclearedPosts(kept)
        : kept
}

const getRecentAuthorIds = (
    posts: PostType[],
    lastSnapshots: (RecommendationSnapshot | null)[]
): Set<string> => {
    const recentAuthorIds = new Set<string>()

    lastSnapshots.forEach((snapshot) => {
        if (!snapshot) return
        snapshot.items.forEach((item) => {
            const post = posts.find((p) => p.id === item.postId)
            if (post && post.authorId) {
                recentAuthorIds.add(post.authorId)
            }
        })
    })

    return recentAuthorIds
}

const getEngagementNormRange = (
    posts: PostType[]
): [number, number] => {
    let minEng = Infinity
    let maxEng = -Infinity

    posts.forEach((post) => {
        const likeCount = post._count?.likes ?? 0
        const replyCount = post._count?.replies ?? 0
        const views = post.views ?? 0

        const eng = likeCount
            + replyCount * 2
            + Math.sqrt(views)

        minEng = Math.min(minEng, eng)
        maxEng = Math.max(maxEng, eng)
    })

    return [
        minEng === Infinity ? 0 : minEng,
        maxEng === -Infinity ? 0 : maxEng
    ]
}

export const generateRecommendations = async (
    userId: string,
    checkInId: string,
    canWrite: WriteGuard = alwaysWrite
): Promise<void> => {
    try {
        const currentCheckIn = await checkInModel.findCheckInById(checkInId)

        if (!currentCheckIn) return

        const profileId = currentCheckIn.profileId

        const allCheckIns = await checkInModel.getCheckIns(profileId, 100)
        const previousCheckIn = allCheckIns.length > 1
            ? allCheckIns[1]
            : undefined

        const firstCheckIn = allCheckIns[allCheckIns.length - 1]
        const daysSinceFirst = firstCheckIn
            ? Math.floor(
                (Date.now() - firstCheckIn.createdAt.getTime())
                / dayInMs
            )
            : 0

        const state = buildCheckInState(
            currentCheckIn,
            previousCheckIn,
            allCheckIns,
            daysSinceFirst
        )

        const latestSnapshot = await recommendationsModel.getLatestSnapshot(userId)
        const lastTwoSnapshots = latestSnapshot ? [latestSnapshot] : []

        const candidateFilters = {
            categories: currentCheckIn.activities.slice(0, 3),
            tags: currentCheckIn.activities,
            terms: state.keyIssueTags
        }

        let candidates = await recommendationsModel.getCandidatePosts(
            candidateFilters.categories,
            candidateFilters.tags,
            candidateFilters.terms,
            50
        )

        const meaning = await findMeaningMatches(
            userId,
            currentCheckIn,
            candidates
        )

        candidates = filterByGating([
            ...candidates,
            ...(meaning?.posts ?? []).filter(
                (post) => !candidates.some(({ id }) => id === post.id)
            )
        ], state, meaning?.cosines)

        candidates = await filterForMood(candidates, currentCheckIn)

        const recentAuthorIds = getRecentAuthorIds(
            candidates,
            lastTwoSnapshots
        )

        if (candidates.length < recConfig.coldStartThreshold) {
            const topEngagement = await forumModel.getPosts({
                filter: PostFilter.POPULAR,
                limit: 10 - candidates.length
            })
            const popularForMood = await filterForMood(
                topEngagement,
                currentCheckIn
            )
            candidates = [
                ...candidates,
                ...popularForMood.filter(
                    (p) => !candidates.some(
                        (c) => c.id === p.id
                    )
                )
            ]
        }

        const engagementRange = getEngagementNormRange(candidates)
        const weights = adaptWeights(state)

        const scored = candidates.map((post) => {
            const scoredPost = scorePost(
                post,
                state,
                weights,
                engagementRange,
                meaning && computeMeaningScore(meaning.cosines.get(post.id))
            )
            if (post.authorId && recentAuthorIds.has(post.authorId)) {
                scoredPost.score *= recConfig.authorFatigueMultiplier
            }
            return scoredPost
        }).sort((a, b) => b.score - a.score)

        const selected = scored.length < 5
            ? scored.slice(0, Math.min(5, scored.length))
            : selectDiversePosts(scored, 5)

        const items: PostRecommendationItem[] = selected.map((s) => ({
            postId: s.post.id,
            score: s.score,
            contentType: s.contentType,
            breakdown: s.breakdown
        }))

        const saved = await canWrite((db) =>
            recommendationsModel.saveSnapshot(
                userId,
                checkInId,
                items,
                db
            )
        )

        if (!saved) {
            logger.warn('Recommendations dropped, job superseded', {
                userId,
                checkInId
            })
            return
        }

        logger.info('Recommendations generated', {
            userId,
            checkInId,
            candidatesBefore: candidates.length,
            candidatesAfter: scored.length,
            selectedCount: items.length,
            contentTypes: items.map((i) => i.contentType).join(','),
            topScores: items
                .slice(0, 3)
                .map((i) => i.score)
                .join(',')
        })
    } catch (err) {
        logger.error('Failed to generate recommendations', {
            userId,
            checkInId,
            error: toLoggableError(err)
        })

        await recommendationsModel.setPendingGeneration(userId, checkInId)
    }
}

export const generateRecommendationsSafely = async (
    userId: string,
    checkInId: string,
    canWrite: WriteGuard = alwaysWrite
): Promise<void> => {
    try {
        await recommendationsModel.setPendingGeneration(userId, checkInId)

        await generateRecommendations(
            userId,
            checkInId,
            canWrite
        )
    } catch (err) {
        logger.error(
            'Recommendations service error',
            {
                userId,
                checkInId,
                error: toLoggableError(err)
            }
        )
    }
}

const getFallbackPosts = async (
    checkIn?: CheckInType
): Promise<RecommendationResponseItem[]> => {
    const fallback = await forumModel.getPosts({
        filter: PostFilter.POPULAR,
        limit: 5
    })
    return (await filterForMood(fallback, checkIn))
        .map(mapPostToRecommendation)
}

export const getRecommendations = async (
    userId: string
): Promise<RecommendationsResponse> => {
    let latestCheckIn: CheckInType | undefined

    try {
        const profileId = await checkInModel.getProfileIdForUser(userId)

        latestCheckIn = (
            await checkInModel.getCheckIns(profileId, 1)
        )[0]

        if (!latestCheckIn) {
            return {
                status: 'processing',
                isStale: false,
                posts: await getFallbackPosts()
            }
        }

        const {
            snapshot,
            generationPending,
            pendingSince
        } =
            await recommendationsModel.getSnapshotWithFlags(
                latestCheckIn.id
            )

        if (
            generationPending
            && pendingSince
            && Date.now() - pendingSince.getTime()
            > recConfig.generationPendingTimeoutMs
        ) {
            await generateRecommendations(userId, latestCheckIn.id)

            const newSnapshot =
                await recommendationsModel.getLatestSnapshot(userId)

            if (newSnapshot?.basedOnCheckInId === latestCheckIn.id) {
                const posts = await Promise.all(
                    newSnapshot.items.map((item) =>
                        forumModel.getPost(item.postId)
                    )
                )

                const validPosts = posts.filter(
                    (p) => p !== null
                ) as PostType[]

                const transformedPosts = validPosts.map(mapPostToRecommendation)

                return {
                    status: 'ready',
                    isStale: false,
                    posts: transformedPosts.length > 0
                        ? transformedPosts
                        : await getFallbackPosts(latestCheckIn),
                    generatedAt: newSnapshot.generatedAt,
                    basedOnCheckInId: newSnapshot.basedOnCheckInId
                }
            }

            return {
                // todo - make statuses enum
                status: 'ready',
                isStale: false,
                posts: await getFallbackPosts(latestCheckIn)
            }
        }

        if (!snapshot) {
            return {
                status: 'processing',
                isStale: false,
                posts: await getFallbackPosts(latestCheckIn)
            }
        }

        const isStale = snapshot.basedOnCheckInId !== latestCheckIn.id

        if (isStale && latestCheckIn.moodScore <= 5) {
            const stalePosts = await Promise.all(
                snapshot.items.map((item) => forumModel.getPost(item.postId))
            )
            const validStalePosts = stalePosts.filter((p) => p !== null) as PostType[]
            const transformedStalePosts = validStalePosts.map(mapPostToRecommendation)
            return {
                status: 'processing',
                isStale: true,
                posts: transformedStalePosts.length > 0
                    ? transformedStalePosts
                    : await getFallbackPosts(latestCheckIn),
                generatedAt: snapshot.generatedAt,
                basedOnCheckInId: snapshot.basedOnCheckInId
            }
        }

        const posts = await Promise.all(
            snapshot.items.map((item) =>
                forumModel.getPost(item.postId)
            )
        )

        const validPosts = posts.filter(
            (p) => p !== null
        ) as PostType[]

        const transformedPosts = validPosts.map(mapPostToRecommendation)

        if (transformedPosts.length < 3) {
            await recommendationsModel.setPendingGeneration(
                userId,
                latestCheckIn.id
            )

            return {
                status: 'processing',
                isStale: false,
                posts: transformedPosts.length > 0
                    ? transformedPosts
                    : await getFallbackPosts(latestCheckIn)
            }
        }

        return {
            status: isStale ? 'processing' : 'ready',
            isStale,
            posts: transformedPosts,
            generatedAt: snapshot.generatedAt,
            basedOnCheckInId: snapshot.basedOnCheckInId
        }
    } catch (err) {
        logger.error('Failed to fetch recommendations', {
            userId,
            error: toLoggableError(err)
        })

        try {
            return {
                status: 'processing',
                isStale: false,
                posts: await getFallbackPosts(latestCheckIn)
            }
        } catch (fallbackErr) {
            logger.error('Failed to fetch fallback recommendations', {
                userId,
                error: toLoggableError(fallbackErr)
            })
            return {
                status: 'processing',
                isStale: false,
                posts: []
            }
        }
    }
}
