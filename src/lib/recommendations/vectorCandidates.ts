import { appConfig } from '../../../config'
import { embeddingConfig } from '../../constants/recommendations/embeddings'
import { getUserShareNotesWithAI } from '../../models/authModel'
import {
    findCosines,
    findNearestPosts
} from '../../models/postEmbeddingModel'
import { getPostsByIds } from '../../models/recommendationsModel'
import type { CheckInType } from '../../types/data/CheckInType'
import type { PostType } from '../../types/data/PostType'
import { toLoggableError } from '../../utils/loggableError'
import logger from '../../utils/logger'

import { embedTexts } from './embeddingClient'

export type MeaningMatches = {
    // The posts nearest in meaning, nearest first
    posts: PostType[]
    // Cosine similarity per post id, for the nearest posts and the keyword ones
    cosines: Map<string, number>
}

// The activities, plus the notes when the user agreed to share notes with AI.
// The query is user content: it is never stored or logged
export const buildQueryText = (
    checkIn: CheckInType,
    shareNotes: boolean
) => [
    ...checkIn.activities,
    ...shareNotes && checkIn.notes ? [checkIn.notes] : []
].join('\n').trim()

// Since this process started: searches by meaning tried, and how many fell back
// to keyword matching. Logged with every fallback so the rate can be read from
// the logs
let searchCount = 0
let fallbackCount = 0

// Searches by meaning. Returns undefined when RAG is off, there is nothing to
// search with, or Bedrock fails: the caller then runs today's keyword path
export const findMeaningMatches = async (
    userId: string,
    checkIn: CheckInType,
    keywordPosts: PostType[]
): Promise<MeaningMatches | undefined> => {
    if (!appConfig.ragEnabled) return undefined

    searchCount += 1

    try {
        const query = buildQueryText(
            checkIn,
            await getUserShareNotesWithAI(userId)
        )

        if (!query) return undefined

        const [vector] = await embedTexts([query], 'search_query')
        const nearest = await findNearestPosts(
            embeddingConfig.modelId,
            vector,
            embeddingConfig.candidateLimit
        )
        const keywordCosines = await findCosines(
            embeddingConfig.modelId,
            vector,
            keywordPosts.map(({ id }) => id)
        )
        const posts = await getPostsByIds(nearest.map(({ postId }) => postId))
        const order = new Map(nearest.map(({ postId }, i) => [postId, i]))

        return {
            posts: posts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)),
            cosines: new Map(
                [...keywordCosines, ...nearest].map(({ postId, cosine }) => [postId, cosine])
            )
        }
    } catch (error) {
        fallbackCount += 1
        logger.warn('Search by meaning failed, using keyword matching', {
            ...toLoggableError(error),
            fallbacks: fallbackCount,
            searches: searchCount
        })

        return undefined
    }
}
