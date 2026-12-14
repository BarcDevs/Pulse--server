export type TagLabel = { en: string; he: string | null }

export type TagType = {
    id: string
    label: TagLabel
    slug: string
    description?: string
    createdAt?: Date
    _count?: {
        posts: number
        followers: number
    }
}

export type PostTagType = {
    id: string
    label: TagLabel
    slug: string
}

export type TagNamesType = {
    name: string
    nameHe: string
    slug: string
}

export type TagConnectionType = {
    where: { slug: string }
    create: TagNamesType & { needsTranslation?: boolean }
}
