import { buildTagConnections, toTagSlug } from '../../lib/forumTags'

const existing = [{ name: 'Physical Therapy', nameHe: 'פיזיותרפיה', slug: 'physical-therapy' }]

describe('forumTags', () => {
    it.each([
        'physical-therapy',
        'PHYSICAL  therapy',
        'פיזיותרפיה'
    ])('connects %s to the existing tag without flagging it', (input) => {
        expect(buildTagConnections([input], existing)).toEqual([
            { where: { slug: 'physical-therapy' }, create: existing[0] }
        ])
    })

    it('creates an unknown tag flagged for translation, keeping its case', () => {
        expect(buildTagConnections(['  Back   Pain '], existing)).toEqual([
            {
                where: { slug: 'back-pain' },
                create: { name: 'Back Pain', nameHe: 'Back Pain', slug: 'back-pain', needsTranslation: true }
            }
        ])
    })

    it('merges two spellings of one tag', () => {
        expect(buildTagConnections(['כאב ברך', 'כאב  ברך!'], existing)).toHaveLength(1)
    })

    it('drops text with no letters or digits', () => {
        expect(buildTagConnections(['!!!', '🙂'], existing)).toEqual([])
    })

    it('turns spaces into hyphens and removes punctuation', () => {
        expect(toTagSlug(" Knee's  Rehab_Plan! ")).toBe('knees-rehab-plan')
    })
})
