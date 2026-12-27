import type { PostType } from '../types/data/PostType'
import type { ReplyType } from '../types/data/ReplyType'

type ThreadPost = {
    id: string
    authorId: string | null
    isAnonymous?: boolean
}

// One alias per thread for the anonymous post's author, so the client can still
// mark their replies there. It is built from the post id, never from the author
const threadAuthorAlias = (postId: string) => `anonymous-post-${postId}`

const replyAlias = (replyId: string) => `anonymous-reply-${replyId}`

// Anyone but the author gets an alias instead of the author's profile id
export const toPublicReply = <T extends ReplyType>(
    reply: T,
    viewerProfileId: string,
    post?: ThreadPost
): T => {
    if (
        !reply.isAnonymous
        || !reply.authorId
        || reply.authorId === viewerProfileId
    ) return reply

    const isAnonymousPostAuthor = post?.isAnonymous
        && post.authorId === reply.authorId

    return {
        ...reply,
        authorId: isAnonymousPostAuthor
            ? threadAuthorAlias(post.id)
            : replyAlias(reply.id)
    }
}

export const toPublicPost = <T extends PostType>(
    post: T,
    viewerProfileId: string
): T => ({
    ...post,
    ...(post.isAnonymous
        && post.authorId !== viewerProfileId
        && { authorId: threadAuthorAlias(post.id) }),
    ...(post.replies && {
        replies: post.replies.map((reply) =>
            toPublicReply(
                reply,
                viewerProfileId,
                post as ThreadPost
            ))
    })
})
