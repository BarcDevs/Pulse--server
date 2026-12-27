import type { RiskPost } from '../prompts/riskClassifierPrompt'

// Groups posts in order so that no group passes maxChars, unless it holds a
// single post that is longer than that by itself
export const splitByLength = (
    posts: RiskPost[],
    maxChars: number
): RiskPost[][] => {
    const groups: RiskPost[][] = []
    let size = 0

    for (const post of posts) {
        const length = post.title.length + post.body.length

        if (!groups.length || size + length > maxChars) {
            groups.push([])
            size = 0
        }

        groups[groups.length - 1].push(post)
        size += length
    }

    return groups
}
