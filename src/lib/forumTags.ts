import type {
    TagConnectionType,
    TagNamesType
} from '../types/data/TagType'

// The same key for 'Physical Therapy', 'physical  therapy' and 'physical-therapy'
export const toTagSlug = (text: string): string =>
    text.trim()
        .toLowerCase()
        .replace(/[\s_-]+/g, '-')
        .replace(/[^\p{L}\p{M}\p{N}-]/gu, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')

const findTag = (slug: string, existing: TagNamesType[]) =>
    existing.find((tag) =>
        [tag.slug, tag.name, tag.nameHe]
            .some((value) => toTagSlug(value) === slug))

const newTag = (input: string, slug: string): TagNamesType & { needsTranslation: boolean } => {
    const name = input.trim().replace(/\s+/g, ' ')

    return {
        name,
        nameHe: name,
        slug,
        needsTranslation: true
    }
}

// Each typed tag becomes a connection to the tag it names in any language,
// or a new tag flagged for translation. Text with no letters or digits is dropped
export const buildTagConnections = (
    inputs: string[],
    existing: TagNamesType[]
): TagConnectionType[] => {
    const connections = new Map<string, TagConnectionType>()

    inputs.forEach((input) => {
        const key = toTagSlug(input)
        if (!key) return

        const found = findTag(key, existing)
        const slug = found?.slug ?? key
        connections.set(slug, {
            where: { slug },
            create: found ?? newTag(input, key)
        })
    })

    return [...connections.values()]
}
