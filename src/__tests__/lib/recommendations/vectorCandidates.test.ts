import { appConfig } from '../../../../config'
import { embedTexts } from '../../../lib/recommendations/embeddingClient'
import {
    buildQueryText,
    findVectorCandidates
} from '../../../lib/recommendations/vectorCandidates'
import { getUserShareNotesWithAI } from '../../../models/authModel'
import { findNearestPosts } from '../../../models/postEmbeddingModel'
import { getPostsByIds } from '../../../models/recommendationsModel'
import type { CheckInType } from '../../../types/data/CheckInType'

jest.mock('../../../lib/recommendations/embeddingClient')
jest.mock('../../../models/authModel')
jest.mock('../../../models/postEmbeddingModel')
jest.mock('../../../models/recommendationsModel')

const checkIn = {
    activities: ['walking', 'yoga'],
    notes: 'my knee hurts'
} as unknown as CheckInType

describe('buildQueryText', () => {
    it('adds the notes only with consent', () => {
        expect(buildQueryText(checkIn, true)).toBe('walking\nyoga\nmy knee hurts')
        expect(buildQueryText(checkIn, false)).toBe('walking\nyoga')
    })

    it('is empty with no activities and no shared notes', () => {
        expect(buildQueryText({ activities: [], notes: 'x' } as unknown as CheckInType, false)).toBe('')
    })
})

describe('findVectorCandidates', () => {
    beforeEach(() => {
        jest.replaceProperty(appConfig, 'ragEnabled', true)
        jest.mocked(getUserShareNotesWithAI).mockResolvedValue(false)
        jest.mocked(embedTexts).mockResolvedValue([[0.1]])
        jest.mocked(findNearestPosts).mockResolvedValue([
            {
                postId: 'b',
                cosine: 0.6
            },
            {
                postId: 'a',
                cosine: 0.5
            }
        ])
        jest.mocked(getPostsByIds).mockResolvedValue([{ id: 'a' }, { id: 'b' }] as never)
    })

    afterEach(() => {
        jest.restoreAllMocks()
        jest.resetAllMocks()
    })

    it('returns the nearest posts in order', async () => {
        const posts = await findVectorCandidates('u1', checkIn)

        expect(posts.map(({ id }) => id)).toEqual(['b', 'a'])
        expect(embedTexts).toHaveBeenCalledWith(['walking\nyoga'], 'search_query')
    })

    it('does nothing when RAG is off', async () => {
        jest.replaceProperty(appConfig, 'ragEnabled', false)

        await expect(findVectorCandidates('u1', checkIn)).resolves.toEqual([])
        expect(embedTexts).not.toHaveBeenCalled()
    })

    it('returns nothing when Bedrock fails', async () => {
        jest.mocked(embedTexts).mockRejectedValue(new Error('timeout'))

        await expect(findVectorCandidates('u1', checkIn)).resolves.toEqual([])
    })
})
