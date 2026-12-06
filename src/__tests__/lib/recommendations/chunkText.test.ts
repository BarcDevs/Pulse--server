import { embeddingConfig } from '../../../constants/recommendations/embeddings'
import { chunkText } from '../../../lib/recommendations/chunkText'

const { chunkSize, chunkOverlap, maxTextLength } = embeddingConfig

const words = (count: number) =>
    Array.from({ length: count }, (_, i) => `word${i}`).join(' ')

describe('chunkText', () => {
    it('keeps a text up to the chunk size whole', () => {
        const text = 'x'.repeat(chunkSize)

        expect(chunkText(text)).toEqual([text])
    })

    it('splits a longer text into chunks the model accepts', () => {
        const chunks = chunkText(words(2000))

        expect(chunks.length).toBeGreaterThan(1)
        chunks.forEach((chunk) =>
            expect(chunk.length).toBeLessThanOrEqual(maxTextLength))
    })

    it('makes each chunk start inside the end of the previous one', () => {
        const chunks = chunkText(words(2000))

        chunks.slice(1).forEach((chunk, i) => {
            const start = chunk.slice(0, 20)

            expect(chunks[i].slice(-chunkOverlap - 20)).toContain(start)
        })
    })

    it('covers the whole text, so the end of a long post is searchable', () => {
        const text = words(2000)
        const chunks = chunkText(text)

        expect(chunks[0].startsWith('word0 ')).toBe(true)
        expect(chunks[chunks.length - 1].endsWith('word1999')).toBe(true)
    })

    it('cuts a text with no spaces at the chunk size', () => {
        const chunks = chunkText('x'.repeat(chunkSize * 3))

        expect(chunks[0]).toHaveLength(chunkSize)
        expect(chunks.length).toBeGreaterThan(3)
    })

    it('chunks a 10,000 character post into at most 9 chunks', () => {
        expect(chunkText(words(1500).slice(0, 10000)).length)
            .toBeLessThanOrEqual(9)
    })
})
