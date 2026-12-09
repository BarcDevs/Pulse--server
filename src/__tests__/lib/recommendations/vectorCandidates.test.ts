import { appConfig } from '../../../../config'
import { embedTexts } from '../../../lib/recommendations/embeddingClient'
import {
    buildQueryText,
    findMeaningMatches
} from '../../../lib/recommendations/vectorCandidates'
import { getUserShareNotesWithAI } from '../../../models/authModel'
import {
    findCosines,
    findNearestPosts
} from '../../../models/postEmbeddingModel'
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

describe('findMeaningMatches', () => {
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
        jest.mocked(findCosines).mockResolvedValue([
            {
                postId: 'k',
                cosine: 0.2
            }
        ])
        jest.mocked(getPostsByIds).mockResolvedValue([{ id: 'a' }, { id: 'b' }] as never)
    })

    afterEach(() => {
        jest.restoreAllMocks()
        jest.resetAllMocks()
    })

    it('returns the nearest posts in order, with cosines for them and the keyword posts', async () => {
        const found = await findMeaningMatches('u1', checkIn, [{ id: 'k' }] as never)

        expect(found?.posts.map(({ id }) => id)).toEqual(['b', 'a'])
        expect(found?.cosines).toEqual(new Map([['k', 0.2], ['b', 0.6], ['a', 0.5]]))
        expect(embedTexts).toHaveBeenCalledWith(['walking\nyoga'], 'search_query')
    })

    it('does nothing when RAG is off', async () => {
        jest.replaceProperty(appConfig, 'ragEnabled', false)

        await expect(findMeaningMatches('u1', checkIn, [])).resolves.toBeUndefined()
        expect(embedTexts).not.toHaveBeenCalled()
    })

    it('returns nothing when Bedrock fails, so the keyword path runs', async () => {
        jest.mocked(embedTexts).mockRejectedValue(new Error('timeout'))

        await expect(findMeaningMatches('u1', checkIn, [])).resolves.toBeUndefined()
    })
})
