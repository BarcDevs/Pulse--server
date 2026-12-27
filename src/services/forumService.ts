import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import { Prisma } from '../../prisma/generated/prisma/client'
import { errorFactory } from '../errors/factory/ErrorFactory'
import {
    ensurePostExists,
    resolveTags,
    validateOwnerHelper
} from '../lib/forumHelpers'
import { buildTagConnections } from '../lib/forumTags'
import { toPublicPost } from '../lib/forumVisibility'
import { createOnce } from '../lib/idempotency'
import * as forumModel from '../models/forumModel'
import * as profileModel from '../models/profileModel'
import type { IdempotencyClaim } from '../types/data/IdempotencyType'
import type {
    NewPostType,
    UpdatePostType
} from '../types/data/PostType'
import type {
    NewReplyType,
    UpdateReplyType
} from '../types/data/ReplyType'
import type { PostQuery, TagQuery } from '../types/query'
import db from '../utils/prismaClient'

// region Validation
export const validateOwner = async (
    schema: 'post' | 'reply',
    postId: string,
    userId: string,
    replyId?: string
) => {
    const profile = await profileModel.getProfileByUserId(userId)
    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    await validateOwnerHelper(
        schema,
        postId,
        profile.id,
        replyId
    )
}
// endregion

// region Posts
export const getPosts = async (
    query?: PostQuery,
    id?: string
) => {
    if (id) return forumModel.getPost(id)

    const posts = await forumModel.getPosts(query)

    // An empty page after a cursor is the end of the list only if the cursor
    // post still exists; otherwise the client would stop scrolling silently
    if (
        query?.cursor
        && posts?.length === 0
        && !await forumModel.postIdExists(query.cursor)
    )
        throw errorFactory.generic.notFound('Cursor')

    return posts
}

export const getPost = async (
    id: string,
    replies?: number
) => forumModel.getPost(id, replies)

// '' matches no author, so a viewer with no profile gets only aliases
export const getViewerProfileId = async (userId: string): Promise<string> =>
    (await profileModel.getProfileByUserId(userId))?.id ?? ''

export const getPostAuthorship = async (postId: string) =>
    await forumModel.getPostAuthorship(postId) ?? undefined

export const getPostsCount = async (
    query?: PostQuery
) => forumModel.getPostsCount(query)

const toTagConnections = async (tags: string[] | undefined) =>
    tags === undefined
        ? undefined
        : buildTagConnections(tags, await forumModel.getTagNames())

// Two posts can create the same new tag at once: the loser hits the unique
// slug, and on the second try finds the tag and connects to it
const retryOnTagRace = async <T>(write: () => Promise<T>): Promise<T> => {
    try {
        return await write()
    } catch (error) {
        if ((error as { code?: string }).code !== 'P2002') throw error
        return write()
    }
}

// The chosen value is remembered on the profile as the next form default
const resolveAnonymity = async (
    userId: string,
    remembered: boolean,
    chosen: boolean | undefined
): Promise<boolean> => {
    if (chosen === undefined) return remembered

    if (chosen !== remembered) {
        await profileModel.updateProfile(userId, {
            anonymousParticipation: chosen
        })
    }

    return chosen
}

export const createPost = async (
    post: NewPostType,
    claim?: IdempotencyClaim
) => {
    const { authorId: userId } = post

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile) {
        throw errorFactory.generic
            .notFound('User profile')
    }

    const isAnonymous = await resolveAnonymity(
        userId,
        profile.anonymousParticipation,
        post.isAnonymous
    )

    const toPost = async () => ({
        ...post,
        tags: await toTagConnections(post.tags),
        authorId: profile.id,
        isAnonymous
    })

    if (!claim)
        return retryOnTagRace(async () =>
            forumModel.createPost(await toPost()))

    return retryOnTagRace(async () => {
        const data = await toPost()

        return db.$transaction(async (tx: PrismaTypes.TransactionClient) => {
            const { resource } = await createOnce(claim, tx, {
                create: () => forumModel.createPost(data, tx),
                idOf: ({ id }) => id,
                load: (id) => forumModel.getPost(
                    id,
                    undefined,
                    tx
                )
            })

            return resource
        })
    })
}

export const updatePost = async (
    id: string,
    post: UpdatePostType
) => {
    return retryOnTagRace(async () => forumModel.updatePost(
        id,
        {
            ...post,
            tags: await toTagConnections(post.tags)
        }
    ))
}

export const deletePost = async (
    id: string
) => forumModel.deletePost(id)

export const sharePost = async (
    id: string
) => {
    try {
        return await forumModel.incrementShareCount(id)
    } catch (err: unknown) {
        if (
            err instanceof Prisma.PrismaClientKnownRequestError
            && err.code === 'P2025'
        ) {
            throw errorFactory.generic.notFound('Post')
        }
        throw err
    }
}
// endregion

// region Tags
export const getTags = async (
    options: TagQuery | {
        filter: 'id'
        id: string
    }
) => resolveTags(options)

export const getTag = async (
    id: string
) => forumModel.getTag(id)

export const reportUnknownTag = async (
    tagName: string
) => forumModel.trackUnknownTagAttempts([tagName])

export const getUnknownTagAttempts = async () =>
    forumModel.getUnknownTagAttempts()

export const getCategoryStats = async () =>
    forumModel.getCategoryStats()
// endregion

// region Likes & Saves
export const togglePostLike = async (
    postId: string,
    userId: string
) => {
    await ensurePostExists(postId)

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    return forumModel.togglePostLike(profile.id, postId)
}

export const recordPostView = async (
    postId: string,
    userId: string
) => {
    const post = await ensurePostExists(postId)

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    if (post.authorId === profile.id) return

    try {
        await forumModel.recordPostView(profile.id, postId)
    } catch (err: unknown) {
        if (
            err instanceof Prisma.PrismaClientKnownRequestError
            && (err.code === 'P2003' || err.code === 'P2025')
        ) {
            throw errorFactory.generic.notFound('Post')
        }
        throw err
    }
}

export const toggleReplyLike = async (
    postId: string,
    replyId: string,
    userId: string
) => {
    const reply = await forumModel.getReply(postId, replyId)

    if (!reply)
        throw errorFactory.generic.notFound('Reply')

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    return forumModel.toggleReplyLike(profile.id, replyId)
}

export const toggleSavePost = async (
    postId: string,
    userId: string
) => {
    await ensurePostExists(postId)

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    return forumModel.toggleSavePost(profile.id, postId)
}

export const getSavedPosts = async (
    userId: string,
    query?: PostQuery
) => {
    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile)
        throw errorFactory.generic.notFound('User profile')

    const posts = await forumModel.getSavedPosts(profile.id, query)

    return posts?.map((post) => toPublicPost(post, profile.id))
}
// endregion

// region Replies
export const createReply = async (
    reply: NewReplyType,
    claim?: IdempotencyClaim
) => {
    const { authorId: userId } = reply

    await ensurePostExists(reply.postId)

    const profile = await profileModel
        .getProfileByUserId(userId)

    if (!profile) {
        throw errorFactory.generic
            .notFound('User profile')
    }

    const isAnonymous = await resolveAnonymity(
        userId,
        profile.anonymousParticipation,
        reply.isAnonymous
    )

    const data = {
        ...reply,
        authorId: profile.id,
        isAnonymous
    }

    if (!claim) return forumModel.createReply(data)

    return db.$transaction(async (tx: PrismaTypes.TransactionClient) => {
        const { resource } = await createOnce(claim, tx, {
            create: () => forumModel.createReply(data, tx),
            idOf: ({ id }) => id,
            load: (id) => forumModel.getReply(
                reply.postId,
                id,
                tx
            )
        })

        return resource
    })
}

export const getReplies = async (
    postId: string,
    limit?: number,
    page?: number,
    cursor?: string
) => {
    await ensurePostExists(postId)

    const replies = await forumModel.getReplies(
        postId,
        limit,
        page,
        cursor
    )

    if (
        cursor
        && replies.length === 0
        && !await forumModel.replyIdExists(cursor, postId)
    )
        throw errorFactory.generic.notFound('Cursor')

    return replies
}

export const getRepliesCount = async (
    postId: string
) => forumModel.getRepliesCount(postId)

export const updateReply = async (
    replyId: string,
    postId: string,
    reply: UpdateReplyType
) =>
    forumModel.updateReply(
        replyId,
        postId,
        reply
    )

export const deleteReply = async (
    replyId: string,
    postId: string
) => forumModel.deleteReply(replyId, postId)
// endregion