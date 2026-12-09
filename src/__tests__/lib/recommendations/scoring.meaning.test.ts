import { computeMeaningScore } from '../../../lib/recommendations/scoring'

describe('computeMeaningScore', () => {
    it.each([
        [undefined, 0],
        [0.1, 0],
        [0.3, 0],
        [0.65, 0.5],
        [1, 1]
    ])('maps cosine %s to %s', (cosine, score) => {
        expect(computeMeaningScore(cosine)).toBeCloseTo(score)
    })
})
