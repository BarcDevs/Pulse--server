import { changelogLimits } from '../../constants/changelog'
import { changelogEntries } from '../../constants/changelogEntries'
import { changelogFileSchema } from '../../schemas/changelog/changelogEntrySchema'

const item = {
    he: 'חדש',
    en: 'New'
}

describe('changelog entries file', () => {
    it('is valid, so the boot sync does not skip it', () => {
        expect(changelogFileSchema.safeParse(changelogEntries).success).toBe(true)
    })
})

describe('changelogFileSchema', () => {
    it('accepts a valid entry', () => {
        expect(changelogFileSchema.safeParse([{
            version: '1.47.0',
            items: [item]
        }]).success).toBe(true)
    })

    it.each([
        ['no items', { version: '1.47.0', items: [] }],
        ['too many items', { version: '1.47.0', items: Array(changelogLimits.maxItems + 1).fill(item) }],
        ['a long item', { version: '1.47.0', items: [{ ...item, en: 'x'.repeat(changelogLimits.maxItemChars + 1) }] }],
        ['an empty translation', { version: '1.47.0', items: [{ ...item, he: ' ' }] }],
        ['a bad version', { version: 'v1.47', items: [item] }]
    ])('rejects %s', (_label, entry) => {
        expect(changelogFileSchema.safeParse([entry]).success).toBe(false)
    })

    it('rejects a version listed twice', () => {
        const entry = {
            version: '1.47.0',
            items: [item]
        }

        expect(changelogFileSchema.safeParse([entry, entry]).success).toBe(false)
    })
})
