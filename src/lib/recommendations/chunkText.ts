import { embeddingConfig } from '../../constants/recommendations/embeddings'

const { chunkSize, chunkOverlap } = embeddingConfig

// A piece of text and what joins it to the piece before it: a line break
// between paragraphs, a space between sentences of one long paragraph
type Unit = {
    text: string
    separator: string
}

// Room left for a unit once a chunk starts with the overlap from the one before
const maxUnitLength = chunkSize - chunkOverlap - 1

const sentencePattern = /[^.!?…]+[.!?…]*\s*/g

// A text with no sentence ends and no spaces is cut at the size limit
const hardSplit = (text: string): string[] => {
    const pieces: string[] = []
    let rest = text

    while (rest.length > maxUnitLength) {
        const space = rest.lastIndexOf(' ', maxUnitLength)
        const end = space > 0 ? space : maxUnitLength

        pieces.push(rest.slice(0, end))
        rest = rest.slice(end).trimStart()
    }

    return [...pieces, rest]
}

const splitSentences = (paragraph: string): string[] =>
    (paragraph.match(sentencePattern) ?? [paragraph])
        .map((sentence) => sentence.trim())
        .flatMap((sentence) =>
            sentence.length > maxUnitLength ? hardSplit(sentence) : [sentence])

// Paragraphs are kept whole. Only a paragraph too long for a chunk is split,
// at sentence ends first
const toUnits = (text: string): Unit[] =>
    text.split(/\n+/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean)
        .flatMap((paragraph) =>
            paragraph.length <= maxUnitLength
                ? [{
                    text: paragraph,
                    separator: '\n'
                }]
                : splitSentences(paragraph).map((sentence, i) => ({
                    text: sentence,
                    separator: i ? ' ' : '\n'
                })))

// The end of the previous chunk that opens the next one: from a sentence or
// paragraph start inside the last chunkOverlap characters, else from a word
// start, so the overlap never starts mid-word
const overlapFrom = (chunk: string): string => {
    const tail = chunk.slice(-chunkOverlap)
    const sentenceStart = tail.search(/(?<=[\n.!?…]\s*)\S/)
    const wordStart = tail.search(/(?<=\s)\S/)
    const start = sentenceStart >= 0 ? sentenceStart : wordStart

    return start >= 0 ? tail.slice(start) : tail
}

// A text up to chunkSize stays whole. A longer one is packed paragraph by
// paragraph into chunks of at most chunkSize characters. Each chunk after the
// first starts with the end of the one before, for context
export const chunkText = (text: string): string[] => {
    if (text.length <= chunkSize) return [text]

    const chunks: string[] = []
    let overlap = ''
    let body = ''

    const assemble = () => overlap ? `${overlap}\n${body}` : body

    toUnits(text).forEach(({ text: unit, separator }) => {
        const joined = body ? body + separator + unit : unit

        if (body && (overlap ? overlap.length + 1 : 0) + joined.length > chunkSize) {
            const chunk = assemble()

            chunks.push(chunk)
            overlap = overlapFrom(chunk)
            body = unit
        } else body = joined
    })

    if (body) chunks.push(assemble())

    return chunks
}
