import { toPublicPost, toPublicReply } from '../../lib/forumVisibility'
import { anonymizeAuthor } from '../../models/queries/postQuery'
import type { PostType } from '../../types/data/PostType'
import type { ReplyType } from '../../types/data/ReplyType'

const WRITER = '11111111-aaaa-bbbb-cccc-000000000001'
const OTHER = '22222222-aaaa-bbbb-cccc-000000000002'

const author = anonymizeAuthor({
    id: WRITER,
    image: 'photo.jpg',
    user: {
        id: 'user-1',
        username: 'dana',
        firstName: 'Dana',
        lastName: 'Levi'
    }
}, true)

const reply = (
    id: string,
    authorId: string | null,
    isAnonymous: boolean
) => ({
    id,
    authorId,
    isAnonymous,
    ...(isAnonymous && { author })
}) as unknown as ReplyType

const post = (isAnonymous: boolean, replies: ReplyType[] = []) => ({
    id: 'post-1',
    authorId: WRITER,
    isAnonymous,
    replies,
    ...(isAnonymous && { author })
}) as unknown as PostType

describe('public forum items', () => {
    it('carry nothing that identifies the anonymous writer', () => {
        const result = toPublicPost(
            post(true, [reply('reply-1', WRITER, true)]),
            OTHER
        )
        const sent = JSON.stringify(result)

        expect(sent).not.toContain(WRITER.slice(0, 8))
        expect(sent).not.toMatch(/user-1|dana|levi|photo/i)
    })

    it('keep the real id for the writer, so edit and delete still work', () => {
        const result = toPublicPost(
            post(true, [reply('reply-1', WRITER, true)]),
            WRITER
        )

        expect(result.authorId).toBe(WRITER)
        expect(result.replies?.[0].authorId).toBe(WRITER)
    })

    it('mark the anonymous post writer inside their own thread only', () => {
        const result = toPublicPost(
            post(true, [reply('reply-1', WRITER, true)]),
            OTHER
        )

        expect(result.replies?.[0].authorId).toBe(result.authorId)
    })

    it('do not connect an anonymous reply to a named post', () => {
        const result = toPublicPost(
            post(false, [reply('reply-1', WRITER, true)]),
            OTHER
        )

        expect(result.authorId).toBe(WRITER)
        expect(result.replies?.[0].authorId).toBe('anonymous-reply-reply-1')
    })

    it('do not connect a named reply to an anonymous post', () => {
        const result = toPublicPost(
            post(true, [reply('reply-1', WRITER, false)]),
            OTHER
        )

        expect(result.replies?.[0].authorId).not.toBe(result.authorId)
    })

    it('leave a deleted author as null', () => {
        expect(toPublicReply(reply('reply-1', null, true), OTHER).authorId)
            .toBeNull()
    })
})
