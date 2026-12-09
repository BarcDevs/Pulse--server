import { appConfig } from '../../../config'
import { embeddingConfig } from '../../constants/recommendations/embeddings'
import { getUserShareNotesWithAI } from '../../models/authModel'
import { findNearestPosts } from '../../models/postEmbeddingModel'
import { getPostsByIds } from '../../models/recommendationsModel'
import type { CheckInType } from '../../types/data/CheckInType'
import type { PostType } from '../../types/data/PostType'
import { toLoggableError } from '../../utils/loggableError'
import logger from '../../utils/logger'

import { embedTexts } from './embeddingClient'

// The activities, plus the notes when the user agreed to share notes with AI.
// The query is user content: it is never stored or logged
export const buildQueryText = (
    checkIn: CheckInType,
    shareNotes: boolean
) => [
    ...checkIn.activities,
    ...shareNotes && checkIn.notes ? [checkIn.notes] : []
].join('\n').trim()

// Posts close in meaning to the check-in, nearest first. Empty when RAG is off,
// there is nothing to search with, or Bedrock fails: the caller then runs on
// keyword candidates alone, as before
export const findVectorCandidates = async (
    userId: string,
    checkIn: CheckInType
): Promise<PostType[]> => {
    if (!appConfig.ragEnabled) return []

    try {
        const query = buildQueryText(
            checkIn,
            await getUserShareNotesWithAI(userId)
        )

        if (!query) return []

        const [vector] = await embedTexts([query], 'search_query')
        const nearest = await findNearestPosts(
            embeddingConfig.modelId,
            vector,
            embeddingConfig.candidateLimit
        )
        const posts = await getPostsByIds(nearest.map(({ postId }) => postId))
        const order = new Map(nearest.map(({ postId }, i) => [postId, i]))

        return posts.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    } catch (error) {
        logger.warn('Vector candidates failed, using keyword candidates only', toLoggableError(error))

        return []
    }
}
