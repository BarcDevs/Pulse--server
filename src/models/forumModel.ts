import {
    Prisma as PrismaNamespace,
    type Prisma as PrismaTypes
} from '../../prisma/generated/prisma/client'
import { FORUM_PAGINATION } from '../constants/forum/pagination'
import { POST_VIEW_WINDOW_MS } from '../constants/forum/postViews'
import type {
    NewPostType,
    PostType,
    UpdatePostType
} from '../types/data/PostType'
import type {
    NewReplyType,
    ReplyType,
    UpdateReplyType
} from '../types/data/ReplyType'
import type { TagType } from '../types/data/TagType'
import type { PostQuery } from '../types/query'
import Prisma from '../utils/prismaClient'

import {
    activeAuthorWhere,
    activeReplyAuthorWhere,
    anonymizeAuthor,
    authorSelect,
    connectTags,
    postInclude,
    postQueryBuilder,
    withReplyCount
} from './queries/postQuery'

type RawTag = {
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

const mapTag = (raw: RawTag): TagType => ({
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

const mapPostTags = <T extends {
    tags?: RawTag[]
    isAnonymous: boolean
    author?: unknown
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    replies?: any[]
}>(
    post: T
): T => ({
    ...withReplyCount(post as T & { replyCount: number }),
    tags: post.tags?.map(mapTag) ?? [],
    ...(post.author !== undefined
        && { author: anonymizeAuthor(post.author as Parameters<typeof anonymizeAuthor>[0], post.isAnonymous) }),
    ...(post.replies !== undefined
        && {
            replies: post.replies.map((reply) => ({
                ...reply,
                ...(reply.author !== undefined
                    && { author: anonymizeAuthor(reply.author as Parameters<typeof anonymizeAuthor>[0], reply.isAnonymous) })
            }))
        })
})

export const getPosts = async (
    query?: PostQuery
): Promise<PostType[]> => {
    const postQuery = postQueryBuilder(query)

    const limit = query?.limit || 10

    const posts = await Prisma.post.findMany({
        take: limit,
        ...(query?.cursor
            ? {
                cursor: { id: query.cursor },
                skip: 1
            }
            : { skip: (query?.page ? query.page - 1 : 0) * limit }),
        ...postQuery
    })
    if (!posts) {
        return null as unknown as PostType[]
    }
    return posts.map(mapPostTags) as unknown as PostType[]
}

export const postIdExists = async (
    id: string
): Promise<boolean> =>
    await Prisma.post.count({ where: { id } }) > 0

export const replyIdExists = async (
    id: string,
    postId: string
): Promise<boolean> =>
    await Prisma.reply.count({ where: { id, postId } }) > 0

export const getPostsCount = async (
    query?: PostQuery
): Promise<{count: number}> => {
    const postQuery =
        query
            ? postQueryBuilder(query)
            : undefined

    return {
        count: await Prisma.post.count({
            where: postQuery?.where
        })
    } as {count: number}
}

export const getPost = async (
    id: string,
    replies?: number
): Promise<PostType | null> => {
    const post = await Prisma.post.findUnique({
        where: {
            id,
            author: {
                user: {
                    active: true
                }
            }
        },
        include: postInclude('single', { replies })
    })
    return post
        ? mapPostTags(post) as unknown as PostType
        : null
}

export const createPost = async (
    post: NewPostType
): Promise<PostType> => {
    const {
        authorId,
        tags,
        ...postData
    } = post

    const created = await Prisma.post.create({
        data: {
            ...postData,
            author: {
                connect: {
                    id: authorId
                }
            },
            tags: {
                ...connectTags(tags || [])
            }
        } as PrismaTypes.PostCreateInput,
        include: postInclude('single')
    })
    return mapPostTags(created) as unknown as PostType
}

export const updatePost = async (
    id: string,
    post: UpdatePostType
): Promise<PostType> => {
    const { tags } = post

    const data: PrismaTypes.PostUpdateInput = {
        updatedAt: new Date(),
        ...(post.title !== undefined
            && { title: post.title }),
        ...(post.body !== undefined
            && { body: post.body }),
        ...(post.category !== undefined
            && { category: post.category })
    }

    if (tags !== undefined) {
        data.tags = {
            set: tags.map((id) => ({ id }))
        }
    }

    const updated = await Prisma.post.update({
        where: {
            id
        },
        data,
        include: postInclude('single')
    })
    return mapPostTags(updated) as unknown as PostType
}

export const deletePost = async (id: string) =>
    Prisma.post.delete({
        where: {
            id
        }
    })

export const incrementShareCount = async (
    id: string
): Promise<{shareCount: number}> =>
    Prisma.post.update({
        where: { id },
        data: { shareCount: { increment: 1 } },
        select: { shareCount: true }
    })

export const getReply = async (
    postId: string,
    replyId: string
): Promise<ReplyType | null> => {
    const reply = await Prisma.reply.findUnique({
        where: {
            id: replyId,
            postId,
            ...activeReplyAuthorWhere
        },
        include: {
            author: {
                select: authorSelect
            }
        }
    })

    return reply
        ? {
            ...reply,
            author: anonymizeAuthor(reply.author, reply.isAnonymous)
        } as unknown as ReplyType
        : null
}

export const getReplies = async (
    postId: string,
    limit?: number,
    page?: number,
    cursor?: string
): Promise<ReplyType[]> => {
    const replies = await Prisma.reply.findMany({
        where: {
            postId,
            ...activeReplyAuthorWhere
        },
        include: {
            author: {
                select: authorSelect
            },
            _count: {
                select: { likes: true }
            }
        },
        orderBy: [
            { createdAt: 'desc' },
            { id: 'desc' }
        ],
        ...(limit !== undefined
            && { take: limit }),
        ...(cursor
            ? {
                cursor: { id: cursor },
                skip: 1
            }
            : limit !== undefined
                && page !== undefined
                && { skip: (page - 1) * limit })
    })

    return replies.map((reply) => ({
        ...reply,
        author: anonymizeAuthor(reply.author, reply.isAnonymous)
    })) as unknown as ReplyType[]
}

export const getRepliesCount = async (
    postId: string
): Promise<{count: number}> => ({
    count: await Prisma.reply.count({
        where: {
            postId,
            ...activeReplyAuthorWhere
        }
    })
})

export const updateReply = async (
    replyId: string,
    postId: string,
    reply: UpdateReplyType
): Promise<ReplyType> =>
    (await Prisma.reply.update({
        where: {
            id: replyId,
            postId
        },
        data: {
            ...reply,
            updatedAt: new Date()
        }
    })) as unknown as ReplyType

export const deleteReply = async (
    replyId: string,
    postId: string
) =>
    Prisma.$transaction(async (tx: PrismaTypes.TransactionClient) => {
        const deleted = await tx.reply.delete({
            where: {
                id: replyId,
                postId
            }
        })
        await tx.post.update({
            where: { id: postId },
            data: { replyCount: { decrement: 1 } }
        })
        return deleted
    })

export const getTags = async (
    search = '',
    limit?: number,
    page = 0
): Promise<TagType[]> => {
    const rows = await Prisma.tag.findMany({
        ...(limit !== undefined
            ? { take: limit }
            : {}),
        ...(limit !== undefined
            ? { skip: page * limit }
            : {}),
        ...(search
            ? { where: { name: { contains: search } } }
            : {}),
        select: {
            id: true,
            name: true,
            nameHe: true,
            slug: true
        }
    })
    return rows?.map(mapTag)
        ?? (null as unknown as TagType[])
}

export const getTag = async (id: string):
    Promise<TagType | null> => {
    const row = await Prisma.tag.findUnique({
        where: { id },
        include: {
            _count: {
                select: {
                    posts: true,
                    followers: true
                }
            }
        }
    })
    return row ? mapTag(row as RawTag) : null
}

export const getPopularTags = async (
    limit = 10
): Promise<TagType[]> => {
    const orderByClause:
        PrismaTypes.TagOrderByWithRelationInput =
        { posts: { _count: 'desc' } }
    const rows = await Prisma.tag.findMany({
        where: { posts: { some: activeAuthorWhere } },
        orderBy: orderByClause,
        take: limit,
        select: {
            id: true,
            name: true,
            nameHe: true,
            slug: true
        }
    })
    return rows.map(mapTag)
}

export const getTagsByPostId = async (
    id: string
): Promise<TagType[]> => {
    const rows = await Prisma.tag.findMany({
        where: { posts: { some: { id } } },
        select: {
            id: true,
            name: true,
            nameHe: true,
            slug: true
        }
    })
    return rows.map(mapTag)
}

export const getExistingTagsByName = async (
    names: string[]
): Promise<string[]> => {
    const tags = await Prisma.tag.findMany({
        where: {
            OR: [
                { slug: { in: names } },
                { name: { in: names } }
            ]
        },
        select: { name: true }
    })
    return tags.map((t) => t.name)
}

export const getTagIdsByNames = async (
    names: string[]
): Promise<string[]> => {
    const tags = await Prisma.tag.findMany({
        where: {
            OR: [
                { name: { in: names } },
                { slug: { in: names } }
            ]
        },
        select: { id: true }
    })
    return tags.map((t) => t.id)
}

export const trackUnknownTagAttempts = async (
    tagNames: string[]
): Promise<void> => {
    await Promise.all(
        tagNames.map((tagName) =>
            Prisma.unknownTagAttempt.upsert({
                where: { tagName },
                update: {
                    count: { increment: 1 }
                },
                create: {
                    tagName,
                    count: 1
                }
            })
        )
    )
}

export const getUnknownTagAttempts = async () =>
    Prisma.unknownTagAttempt.findMany({
        orderBy: { count: 'desc' }
    })

export const getCategoryStats = async ():
    Promise<{
        category: string
        count: number
    }[]> => {
    const rows = await Prisma.post.groupBy({
        by: ['category'],
        _count: { category: true }
    })
    const mapped = rows.map((r) => ({
        category: r.category,
        count: r._count.category
    }))
    const total = mapped.reduce(
        (sum, r) => sum + r.count,
        0
    )
    return [
        {
            category: 'all',
            count: total
        },
        ...mapped
    ]
}

export const recordPostView = async (
    profileId: string,
    postId: string
): Promise<boolean> => {
    const now = new Date()
    const windowStart = new Date(
        now.getTime() - POST_VIEW_WINDOW_MS
    )

    return Prisma.$transaction(async (tx) => {
        const renewed = await tx.postView.updateMany({
            where: {
                profileId,
                postId,
                lastViewedAt: { lt: windowStart }
            },
            data: { lastViewedAt: now }
        })

        let counted = renewed.count > 0

        if (!counted) {
            const created = await tx.postView.createMany({
                data: {
                    profileId,
                    postId,
                    lastViewedAt: now
                },
                skipDuplicates: true
            })
            counted = created.count > 0
        }

        if (counted) {
            await tx.post.update({
                where: { id: postId },
                data: { views: { increment: 1 } }
            })
        }

        return counted
    })
}

export const togglePostLike = async (
    profileId: string,
    postId: string
): Promise<{liked: boolean; likes: number}> => {
    const deleted = await Prisma.postLike.deleteMany({
        where: { profileId, postId }
    })

    let liked: boolean
    if (deleted.count === 0) {
        try {
            await Prisma.postLike.create({
                data: { profileId, postId }
            })
            liked = true
        } catch (e) {
            if (
                e instanceof PrismaNamespace
                    .PrismaClientKnownRequestError
                && e.code === 'P2002'
            ) {
                liked = true
            } else {
                throw e
            }
        }
    } else {
        liked = false
    }

    const likes = await Prisma.postLike.count({
        where: { postId }
    })
    return { liked, likes }
}

export const toggleReplyLike = async (
    profileId: string,
    replyId: string
): Promise<{liked: boolean; likes: number}> => {
    const deleted = await Prisma.replyLike.deleteMany({
        where: { profileId, replyId }
    })

    let liked: boolean
    if (deleted.count === 0) {
        try {
            await Prisma.replyLike.create({
                data: { profileId, replyId }
            })
            liked = true
        } catch (e) {
            if (
                e instanceof PrismaNamespace
                    .PrismaClientKnownRequestError
                && e.code === 'P2002'
            ) {
                liked = true
            } else {
                throw e
            }
        }
    } else {
        liked = false
    }

    const likes = await Prisma.replyLike.count({
        where: { replyId }
    })
    return { liked, likes }
}

export const toggleSavePost = async (
    profileId: string,
    postId: string
): Promise<{saved: boolean}> => {
    const deleted = await Prisma.savedPost.deleteMany({
        where: { profileId, postId }
    })

    if (deleted.count === 0) {
        try {
            await Prisma.savedPost.create({
                data: { profileId, postId }
            })
            return { saved: true }
        } catch (e) {
            if (
                e instanceof PrismaNamespace
                    .PrismaClientKnownRequestError
                && e.code === 'P2002'
            ) {
                return { saved: true }
            }
            throw e
        }
    }

    return { saved: false }
}

export const getSavedPosts = async (
    profileId: string,
    query?: PostQuery
): Promise<PostType[]> => {
    const postQuery = postQueryBuilder(query, {
        where: {
            savedBy: { some: { profileId } }
        }
    })

    const posts = await Prisma.post.findMany({
        take: query?.limit || 10,
        skip:
            (query?.page ? query.page - 1 : 0)
            * (query?.limit || 10),
        ...postQuery
    })

    if (!posts) {
        return null as unknown as PostType[]
    }
    return posts.map(mapPostTags) as unknown as PostType[]
}

export const getProfileInteractions = async (
    profileId: string,
    includePosts: boolean
) => {
    if (includePosts) {
        const [
            likedPostRows,
            likedReplyRows,
            savedPostRows
        ] = await Promise.all([
            Prisma.postLike.findMany({
                where: {
                    profileId,
                    post: activeAuthorWhere
                },
                orderBy: { likedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTIONS,
                include: {
                    post: {
                        include: postInclude('multiple')
                    }
                }
            }),
            Prisma.replyLike.findMany({
                where: {
                    profileId,
                    reply: activeReplyAuthorWhere
                },
                orderBy: { likedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTIONS,
                include: {
                    reply: {
                        include: {
                            author: {
                                select: authorSelect
                            }
                        }
                    }
                }
            }),
            Prisma.savedPost.findMany({
                where: {
                    profileId,
                    post: activeAuthorWhere
                },
                orderBy: { savedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTIONS,
                include: {
                    post: {
                        include: postInclude('multiple')
                    }
                }
            })
        ])

        return {
            likedPosts: likedPostRows.map(
                (r) => mapPostTags(r.post)
            ),
            likedReplies: likedReplyRows.map(
                (r) => ({
                    ...r.reply,
                    author: anonymizeAuthor(r.reply.author, r.reply.isAnonymous)
                })
            ),
            savedPosts: savedPostRows.map(
                (r) => mapPostTags(r.post)
            )
        }
    }

    const [
        likedPostRows,
        likedReplyRows,
        savedPostRows
    ] =
        await Promise.all([
            Prisma.postLike.findMany({
                where: { profileId },
                orderBy: { likedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTION_IDS,
                select: { postId: true }
            }),
            Prisma.replyLike.findMany({
                where: { profileId },
                orderBy: { likedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTION_IDS,
                select: { replyId: true }
            }),
            Prisma.savedPost.findMany({
                where: { profileId },
                orderBy: { savedAt: 'desc' },
                take: FORUM_PAGINATION.MAX_PROFILE_INTERACTION_IDS,
                select: { postId: true }
            })
        ])

    return {
        likedPostIds: likedPostRows.map(
            (r) => r.postId
        ),
        likedReplyIds: likedReplyRows.map(
            (r) => r.replyId
        ),
        savedPostIds: savedPostRows.map(
            (r) => r.postId
        )
    }
}

export const createReply = async (
    reply: NewReplyType
): Promise<ReplyType> => {
    const {
        authorId,
        postId,
        body,
        isAnonymous
    } = reply

    return Prisma.$transaction(async (tx: PrismaTypes.TransactionClient) => {
        const created = await tx.reply.create({
            data: {
                body,
                isAnonymous,
                author: {
                    connect: {
                        id: authorId
                    }
                },
                post: {
                    connect: {
                        id: postId
                    }
                }
            } as PrismaTypes.ReplyCreateInput
        })
        await tx.post.update({
            where: { id: postId },
            data: { replyCount: { increment: 1 } }
        })
        return created as unknown as ReplyType
    })
}
