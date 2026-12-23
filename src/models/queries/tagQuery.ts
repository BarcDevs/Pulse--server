import type { TagType } from '../../types/data/TagType'

export type RawTag = {
    id: string
    name: string
    nameHe: string
    slug: string
    description?: string | null
    createdAt?: Date
    _count?: {
        posts: number
        followers: number
    }
}

export const mapTag = (raw: RawTag): TagType => ({
    id: raw.id,
    label: {
        en: raw.name,
        he: raw.nameHe
    },
    slug: raw.slug,
    ...(raw.description != null
        && { description: raw.description }),
    ...(raw.createdAt
        && { createdAt: raw.createdAt }),
    ...(raw._count && { _count: raw._count })
})
