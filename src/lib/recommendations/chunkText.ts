import { embeddingConfig } from '../../constants/recommendations/embeddings'

const { chunkSize, chunkOverlap } = embeddingConfig

// Prefers to end a window at a space inside its last overlap, so a word is not
// cut in half
const windowEnd = (text: string, start: number) => {
    const hardEnd = start + chunkSize

    if (hardEnd >= text.length) return text.length

    const space = text.lastIndexOf(' ', hardEnd)

    return space > hardEnd - chunkOverlap ? space : hardEnd
}

// A text up to chunkSize stays whole. A longer one becomes windows of about
// chunkSize characters, each starting chunkOverlap before the previous one
// ended, so a sentence on a boundary is whole in one of the two chunks
export const chunkText = (text: string): string[] => {
    if (text.length <= chunkSize) return [text]

    const chunks: string[] = []
    let start = 0

    while (start < text.length) {
        const end = windowEnd(text, start)

        chunks.push(text.slice(start, end))

        if (end >= text.length) break

        start = end - chunkOverlap
    }

    return chunks
}
