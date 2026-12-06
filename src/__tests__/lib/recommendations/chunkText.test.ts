import { embeddingConfig } from '../../../constants/recommendations/embeddings'
import { chunkText } from '../../../lib/recommendations/chunkText'

const { chunkSize, chunkOverlap, maxTextLength } = embeddingConfig

const paragraph = (label: string, length: number) =>
    `${label} ` + Array.from(
        { length: Math.ceil(length / 6) },
        (_, i) => `w${i % 10}xyz`
    ).join(' ').slice(0, length - label.length - 1).trimEnd()

const sentences = (count: number) =>
    Array.from({ length: count }, (_, i) => `Sentence number ${i} is here.`)
        .join(' ')

describe('chunkText', () => {
    it('keeps a text up to the chunk size whole', () => {
        const text = 'x'.repeat(chunkSize)

        expect(chunkText(text)).toEqual([text])
    })

    it('never cuts a paragraph that fits in a chunk', () => {
        const paragraphs = Array.from(
            { length: 12 },
            (_, i) => paragraph(`P${i}`, 400)
        )
        const chunks = chunkText(paragraphs.join('\n\n'))

        expect(chunks.length).toBeGreaterThan(1)
        paragraphs.forEach((p) =>
            expect(chunks.some((chunk) => chunk.includes(p))).toBe(true))
    })

    it('keeps every chunk within what the model accepts', () => {
        const chunks = chunkText(sentences(900))

        chunks.forEach((chunk) =>
            expect(chunk.length).toBeLessThanOrEqual(chunkSize))
        expect(chunkSize).toBeLessThanOrEqual(maxTextLength)
    })

    it('starts each chunk with the end of the previous one', () => {
        const paragraphs = Array.from(
            { length: 12 },
            (_, i) => `${sentences(8)} End of ${i}.`
        )
        const chunks = chunkText(paragraphs.join('\n'))

        chunks.slice(1).forEach((chunk, i) => {
            const opening = chunk.split('\n')[0]

            expect(opening.length).toBeLessThanOrEqual(chunkOverlap)
            expect(chunks[i].endsWith(opening)).toBe(true)
        })
    })

    it('splits a too long paragraph at sentence ends', () => {
        const chunks = chunkText(sentences(300))

        expect(chunks.length).toBeGreaterThan(1)
        chunks.forEach((chunk) => expect(chunk.endsWith('here.')).toBe(true))
    })

    it('covers the whole text, so the end of a long post is searchable', () => {
        const chunks = chunkText(sentences(300))

        expect(chunks[0].startsWith('Sentence number 0 ')).toBe(true)
        expect(chunks[chunks.length - 1].endsWith('number 299 is here.'))
            .toBe(true)
    })

    it('cuts a text with no breaks at all within the limit', () => {
        const chunks = chunkText('x'.repeat(chunkSize * 3))

        chunks.forEach((chunk) =>
            expect(chunk.length).toBeLessThanOrEqual(chunkSize))
    })

    it('chunks a 10,000 character post into at most 12 chunks', () => {
        expect(chunkText(sentences(400).slice(0, 10000)).length)
            .toBeLessThanOrEqual(12)
    })
})
