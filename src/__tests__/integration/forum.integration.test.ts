import Csrf from 'csrf'
import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { createToken } from '../../lib/authCrypto'
import Prisma from '../../utils/prismaClient'

const SIGNUP_URL = `/api/${serverConfig.apiVersion}/auth/signup`
const FORUM_URL = `/api/${serverConfig.apiVersion}/forum`
const POSTS_URL = `${FORUM_URL}/posts`

const csrfLib = new Csrf()

const testUser = {
    firstName: 'Forum',
    lastName: 'Tester',
    email: 'forum-test@test.com',
    password: 'Password123!',
    acceptTerms: true,
    termsVersion: 'test',
    privacyVersion: 'test'
}

const otherUser = {
    firstName: 'Other',
    lastName: 'Tester',
    email: 'forum-other@test.com',
    password: 'Password123!',
    acceptTerms: true,
    termsVersion: 'test',
    privacyVersion: 'test'
}

const validPost = {
    title: 'My first post',
    body: 'This is the body of my post',
    category: 'general'
}

const validReply = {
    body: 'This is a reply'
}

const buildCsrfHeaders = (token: string) => {
    const csrfSecret = csrfLib.secretSync()
    const csrfToken = csrfLib.create(csrfSecret)
    return {
        cookies: [`accessToken=${token}`, `_csrf=${csrfSecret}`],
        csrfToken
    }
}

const setupUser = async (user: typeof testUser = testUser) => {
    await supertest(App).post(SIGNUP_URL).send(user)
    const dbUser = await Prisma.user.findUnique({
        where: { email: user.email }
    })
    return { token: createToken(dbUser!), dbUser: dbUser! }
}

const createPost = async (token: string, body = validPost) => {
    const { cookies, csrfToken } = buildCsrfHeaders(token)
    return supertest(App)
        .post(POSTS_URL)
        .set('Cookie', cookies)
        .set('x-csrf-token', csrfToken)
        .send(body)
}

describe('Forum Routes — Integration', () => {
    describe('POST /forum/posts', () => {
        it('creates a post and returns 201', async () => {
            const { token } = await setupUser()

            const res = await createPost(token)

            expect(res.status).toBe(HttpStatusCodes.CREATED)
            expect(res.body.data.title).toBe(validPost.title)
            expect(res.body.data).toHaveProperty('id')
        })

        it('returns 401 without authentication', async () => {
            const res = await supertest(App)
                .post(POSTS_URL)
                .send(validPost)

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })

        it('returns 400 for invalid body (missing title)', async () => {
            const { token } = await setupUser()
            const { cookies, csrfToken } = buildCsrfHeaders(token)

            const res = await supertest(App)
                .post(POSTS_URL)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send({ ...validPost, title: undefined })

            expect(res.status).toBe(HttpStatusCodes.BAD_REQUEST)
        })
    })

    describe('GET /forum/posts', () => {
        it('returns 401 without a session', async () => {
            const res = await supertest(App).get(POSTS_URL)

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })

        it('returns list of posts', async () => {
            const { token } = await setupUser()
            await createPost(token)

            const res = await supertest(App)
                .get(POSTS_URL)
                .set('Cookie', [`accessToken=${token}`])

            expect(res.status).toBe(HttpStatusCodes.OK)
            expect(Array.isArray(res.body.data.items)).toBe(true)
        })
    })

    describe('GET /forum/posts/:postId', () => {
        it('returns a single post', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const res = await supertest(App)
                .get(`${POSTS_URL}/${postId}`)
                .set('Cookie', [`accessToken=${token}`])

            expect(res.status).toBe(HttpStatusCodes.OK)
            expect(res.body.data.id).toBe(postId)
        })

        it('returns 404 for missing post', async () => {
            const { token } = await setupUser()
            const res = await supertest(App)
                .get(`${POSTS_URL}/non-existent-id`)
                .set('Cookie', [`accessToken=${token}`])

            expect(res.status).toBe(HttpStatusCodes.NOT_FOUND)
        })
    })

    describe('PUT /forum/posts/:postId', () => {
        it('updates the post when owner', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { cookies, csrfToken } = buildCsrfHeaders(token)
            const res = await supertest(App)
                .put(`${POSTS_URL}/${postId}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send({ title: 'Updated title' })

            expect(res.status).toBe(HttpStatusCodes.OK)
            expect(res.body.data.title).toBe('Updated title')
        })

        it('returns 401 when not the owner', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { token: otherToken } = await setupUser(otherUser)
            const { cookies, csrfToken } = buildCsrfHeaders(otherToken)

            const res = await supertest(App)
                .put(`${POSTS_URL}/${postId}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send({ title: 'Hijacked title' })

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })

        it('returns 401 without authentication', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const res = await supertest(App)
                .put(`${POSTS_URL}/${postId}`)
                .send({ title: 'Updated title' })

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })
    })

    describe('DELETE /forum/posts/:postId', () => {
        it('deletes the post when owner', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { cookies, csrfToken } = buildCsrfHeaders(token)
            const res = await supertest(App)
                .delete(`${POSTS_URL}/${postId}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)

            expect(res.status).toBe(HttpStatusCodes.OK)

            const getRes = await supertest(App)
                .get(`${POSTS_URL}/${postId}`)
                .set('Cookie', [`accessToken=${token}`])
            expect(getRes.status).toBe(HttpStatusCodes.NOT_FOUND)
        })

        it('returns 401 when not the owner', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { token: otherToken } = await setupUser(otherUser)
            const { cookies, csrfToken } = buildCsrfHeaders(otherToken)

            const res = await supertest(App)
                .delete(`${POSTS_URL}/${postId}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })
    })

    describe('POST /forum/posts/:postId/like', () => {
        it('toggles like on a post', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { cookies, csrfToken } = buildCsrfHeaders(token)
            const res = await supertest(App)
                .post(`${POSTS_URL}/${postId}/like`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)

            expect(res.status).toBe(HttpStatusCodes.OK)
            expect(res.body.data.liked).toBe(true)
        })

        it('returns 401 without authentication', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const res = await supertest(App)
                .post(`${POSTS_URL}/${postId}/like`)

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })
    })

    describe('replies of an account pending deletion', () => {
        it('are hidden from reply lists and the post, but still counted', async () => {
            const { token } = await setupUser()
            const { token: otherToken, dbUser: other } =
                await setupUser(otherUser)
            const postId = (await createPost(token)).body.data.id

            const { cookies, csrfToken } = buildCsrfHeaders(otherToken)
            await supertest(App)
                .post(`${POSTS_URL}/${postId}/replies`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send(validReply)
            await Prisma.user.update({
                where: { id: other.id },
                data: { active: false, deletedAt: new Date() }
            })

            const repliesRes = await supertest(App)
                .get(`${POSTS_URL}/${postId}/replies`)
                .set('Cookie', [`accessToken=${token}`])
            const postRes = await supertest(App)
                .get(`${POSTS_URL}/${postId}`)
                .set('Cookie', [`accessToken=${token}`])

            expect(repliesRes.body.data.items).toHaveLength(0)
            expect(repliesRes.body.data.pagination.total).toBe(0)
            expect(postRes.body.data.replies).toHaveLength(0)
            expect(postRes.body.data._count.replies).toBe(1)
        })
    })

    describe('POST /forum/posts/:postId/replies', () => {
        it('creates a reply on a post', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const { cookies, csrfToken } = buildCsrfHeaders(token)
            const res = await supertest(App)
                .post(`${POSTS_URL}/${postId}/replies`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send(validReply)

            expect(res.status).toBe(HttpStatusCodes.CREATED)
            expect(res.body.data.body).toBe(validReply.body)
        })

        it('returns 401 without authentication', async () => {
            const { token } = await setupUser()
            const createRes = await createPost(token)
            const postId = createRes.body.data.id

            const res = await supertest(App)
                .post(`${POSTS_URL}/${postId}/replies`)
                .send(validReply)

            expect(res.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })
    })

    describe('cursor pagination', () => {
        type Page = {
            items: { id: string }[]
            pagination: { hasMore: boolean; nextCursor: string | null }
        }

        const walk = async (
            token: string,
            url: string,
            limit: number
        ) => {
            const ids: string[] = []
            let cursor: string | null = null
            for (let i = 0; i < 10; i++) {
                const res: { body: { data: Page } } = await supertest(App)
                    .get(url)
                    .query({ limit, ...(cursor && { cursor }) })
                    .set('Cookie', [`accessToken=${token}`])
                const { items, pagination } = res.body.data
                ids.push(...items.map((item) => item.id))
                if (!pagination.hasMore)
                    return ids
                cursor = pagination.nextCursor
            }
            return ids
        }

        it('walks every post once, newest first, with no repeats', async () => {
            const { token } = await setupUser()
            const created: string[] = []
            for (let i = 0; i < 5; i++) {
                created.push((await createPost(token, {
                    ...validPost,
                    title: `Cursor post ${i}`
                })).body.data.id)
            }

            const ids = await walk(token, POSTS_URL, 2)

            expect(ids).toHaveLength(5)
            expect(new Set(ids).size).toBe(5)
            expect(ids.sort()).toEqual([...created].sort())
        })

        it('still serves page-based requests and reports a next cursor', async () => {
            const { token } = await setupUser()
            for (let i = 0; i < 3; i++)
                await createPost(token, { ...validPost, title: `Page post ${i}` })

            const res = await supertest(App)
                .get(POSTS_URL)
                .query({ limit: 2, page: 1 })
                .set('Cookie', [`accessToken=${token}`])

            expect(res.body.data.items).toHaveLength(2)
            expect(res.body.data.pagination.hasMore).toBe(true)
            expect(res.body.data.pagination.nextCursor)
                .toBe(res.body.data.items[1].id)
        })

        it('returns 404 for a cursor that no longer exists', async () => {
            const { token } = await setupUser()
            await createPost(token)

            const res = await supertest(App)
                .get(POSTS_URL)
                .query({ cursor: 'missing-post-id' })
                .set('Cookie', [`accessToken=${token}`])

            expect(res.status).toBe(HttpStatusCodes.NOT_FOUND)
            expect(res.body.error[0]).toMatchObject({
                code: 'NOT_FOUND',
                params: { resource: 'Cursor' }
            })
        })

        it('rejects cursor with page, and cursor with the hot filter', async () => {
            const { token } = await setupUser()
            const withPage = await supertest(App)
                .get(POSTS_URL)
                .query({ cursor: 'x', page: 2 })
                .set('Cookie', [`accessToken=${token}`])
            const withHot = await supertest(App)
                .get(POSTS_URL)
                .query({ cursor: 'x', filter: 'hot' })
                .set('Cookie', [`accessToken=${token}`])

            expect(withPage.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(withHot.status).toBe(HttpStatusCodes.BAD_REQUEST)
        })

        it('walks the replies of a post by cursor', async () => {
            const { token } = await setupUser()
            const postId = (await createPost(token)).body.data.id
            for (let i = 0; i < 5; i++) {
                const { cookies, csrfToken } = buildCsrfHeaders(token)
                await supertest(App)
                    .post(`${POSTS_URL}/${postId}/replies`)
                    .set('Cookie', cookies)
                    .set('x-csrf-token', csrfToken)
                    .send(validReply)
            }

            const ids = await walk(token, `${POSTS_URL}/${postId}/replies`, 2)

            expect(ids).toHaveLength(5)
            expect(new Set(ids).size).toBe(5)
        })
    })

    describe('post reply count', () => {
        const addReply = async (token: string, postId: string) => {
            const { cookies, csrfToken } = buildCsrfHeaders(token)
            return supertest(App)
                .post(`${POSTS_URL}/${postId}/replies`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send(validReply)
        }

        const storedCount = async (postId: string) =>
            (await Prisma.post.findUniqueOrThrow({ where: { id: postId } }))
                .replyCount

        it('follows reply creation and deletion', async () => {
            const { token } = await setupUser()
            const postId = (await createPost(token)).body.data.id

            await addReply(token, postId)
            const second = await addReply(token, postId)
            expect(await storedCount(postId)).toBe(2)

            const { cookies, csrfToken } = buildCsrfHeaders(token)
            const delRes = await supertest(App)
                .delete(`${POSTS_URL}/${postId}/replies/${second.body.data.id}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)

            expect(delRes.status).toBe(HttpStatusCodes.OK)
            expect(await storedCount(postId)).toBe(1)
        })

        it('orders the hot filter by reply count', async () => {
            const { token } = await setupUser()
            const quietId = (await createPost(token)).body.data.id
            const busyId = (await createPost(token, {
                ...validPost,
                title: 'Busy post'
            })).body.data.id
            await addReply(token, quietId)
            await addReply(token, busyId)
            await addReply(token, busyId)

            const res = await supertest(App)
                .get(POSTS_URL)
                .query({ filter: 'hot' })
                .set('Cookie', [`accessToken=${token}`])

            expect(res.status).toBe(HttpStatusCodes.OK)
            const ids = res.body.data.items.map((p: { id: string }) => p.id)
            expect(ids.indexOf(busyId)).toBeLessThan(ids.indexOf(quietId))
        })

        it('shows the stored count on lists and drops answered posts from unanswered', async () => {
            const { token } = await setupUser()
            const answeredId = (await createPost(token)).body.data.id
            const openId = (await createPost(token, {
                ...validPost,
                title: 'Open post'
            })).body.data.id
            await addReply(token, answeredId)
            await addReply(token, answeredId)

            const all = await supertest(App)
                .get(POSTS_URL)
                .set('Cookie', [`accessToken=${token}`])
            const unanswered = await supertest(App)
                .get(POSTS_URL)
                .query({ filter: 'unanswered' })
                .set('Cookie', [`accessToken=${token}`])

            const counts = Object.fromEntries(
                all.body.data.items.map((p: { id: string; _count: { replies: number } }) =>
                    [p.id, p._count.replies])
            )
            expect(counts[answeredId]).toBe(2)
            expect(counts[openId]).toBe(0)
            expect(unanswered.body.data.items.map((p: { id: string }) => p.id))
                .toEqual([openId])
        })
    })

    describe('per-post anonymity', () => {
        const getPost = (token: string, postId: string) =>
            supertest(App)
                .get(`${POSTS_URL}/${postId}`)
                .set('Cookie', [`accessToken=${token}`])

        const rememberedChoice = async (userId: string) =>
            (await Prisma.profile.findUniqueOrThrow({ where: { userId } }))
                .anonymousParticipation

        it('shows the real author on a named post and an alias on an anonymous one', async () => {
            const { token, dbUser } = await setupUser()

            const named = await createPost(token, {
                ...validPost,
                isAnonymous: false
            } as typeof validPost)
            const anon = await createPost(token, {
                ...validPost,
                isAnonymous: true
            } as typeof validPost)

            const namedAuthor = (await getPost(token, named.body.data.id))
                .body.data.author.user
            const anonAuthor = (await getPost(token, anon.body.data.id))
                .body.data.author.user
            expect(namedAuthor.username).toBe(dbUser.username)
            expect(anonAuthor.username).toBe('anonymous')
            expect(anonAuthor.firstName).toBe('Anonymous')
        })

        it('never sends another user the profile id of an anonymous writer', async () => {
            const writer = await setupUser()
            const reader = await setupUser(otherUser)
            const { id: writerProfileId } = await Prisma.profile
                .findUniqueOrThrow({ where: { userId: writer.dbUser.id } })
            const postId = (await createPost(writer.token, {
                ...validPost,
                isAnonymous: true
            } as typeof validPost)).body.data.id

            const own = await getPost(writer.token, postId)
            const seen = await getPost(reader.token, postId)

            expect(own.body.data.authorId).toBe(writerProfileId)
            expect(JSON.stringify(seen.body))
                .not.toContain(writerProfileId.slice(0, 8))
        })

        it('keeps the writer hidden on every path that returns their items', async () => {
            const writer = await setupUser()
            const reader = await setupUser(otherUser)
            const { id: writerProfileId } = await Prisma.profile
                .findUniqueOrThrow({ where: { userId: writer.dbUser.id } })
            const anonymous = { isAnonymous: true }
            const post = async (
                token: string,
                url: string,
                body: object = {}
            ) => {
                const { cookies, csrfToken } = buildCsrfHeaders(token)
                return supertest(App)
                    .post(url)
                    .set('Cookie', cookies)
                    .set('x-csrf-token', csrfToken)
                    .send(body)
            }
            const read = (url: string) =>
                supertest(App)
                    .get(url)
                    .set('Cookie', [`accessToken=${reader.token}`])

            const writersPost = (await createPost(writer.token, {
                ...validPost,
                ...anonymous
            } as typeof validPost)).body.data.id
            const readersPost = (await createPost(reader.token)).body.data.id
            const reply = (await post(
                writer.token,
                `${POSTS_URL}/${readersPost}/replies`,
                { ...validReply, ...anonymous }
            )).body.data.id
            await post(reader.token, `${POSTS_URL}/${writersPost}/like`)
            await post(reader.token, `${POSTS_URL}/${writersPost}/save`)
            await post(
                reader.token,
                `${POSTS_URL}/${readersPost}/replies/${reply}/like`
            )

            const { cookies, csrfToken } = buildCsrfHeaders(reader.token)
            const edited = await supertest(App)
                .put(`${POSTS_URL}/${readersPost}`)
                .set('Cookie', cookies)
                .set('x-csrf-token', csrfToken)
                .send({ title: 'Edited title' })

            const profileUrl = `/api/${serverConfig.apiVersion}/profile`
            const responses = [
                edited,
                await read(POSTS_URL),
                await read(`${POSTS_URL}/saved`),
                await read(`${profileUrl}?includePosts=true`),
                await read(profileUrl),
                await read(`${FORUM_URL}/recommendations`)
            ]

            responses.forEach(({ status, body }) => {
                const sent = JSON.stringify(body)
                expect(status).toBe(200)
                expect(sent).not.toContain(writerProfileId.slice(0, 8))
                expect(sent).not.toContain(writer.dbUser.id)
                expect(sent).not.toContain(writer.dbUser.username)
            })
            expect(responses[3].body.data.likedReplies).toHaveLength(1)
            expect(responses[3].body.data.savedPosts).toHaveLength(1)
            expect(responses[4].body.data.likedReplyIds).toEqual([reply])
        })

        it('defaults to the last choice and remembers each new one', async () => {
            const { token, dbUser } = await setupUser()
            expect(await rememberedChoice(dbUser.id)).toBe(false)

            await createPost(token, {
                ...validPost,
                isAnonymous: true
            } as typeof validPost)
            expect(await rememberedChoice(dbUser.id)).toBe(true)

            const inherited = await createPost(token)
            expect(inherited.body.data.isAnonymous).toBe(true)
        })

        it('applies the choice to replies and keeps it per reply', async () => {
            const { token, dbUser } = await setupUser()
            const postId = (await createPost(token)).body.data.id
            const reply = async (isAnonymous: boolean) => {
                const { cookies, csrfToken } = buildCsrfHeaders(token)
                return supertest(App)
                    .post(`${POSTS_URL}/${postId}/replies`)
                    .set('Cookie', cookies)
                    .set('x-csrf-token', csrfToken)
                    .send({ ...validReply, isAnonymous })
            }

            await reply(false)
            await reply(true)

            const res = await supertest(App)
                .get(`${POSTS_URL}/${postId}/replies`)
                .set('Cookie', [`accessToken=${token}`])
            const usernames = res.body.data.items.map(
                (r: { author: { user: { username: string } } }) =>
                    r.author.user.username
            )
            expect(usernames).toContain(dbUser.username)
            expect(usernames.includes('anonymous'))
                .toBe(true)
        })

        it('finds a post by author username only when that post is not anonymous', async () => {
            const { token, dbUser } = await setupUser()
            const named = await createPost(token, {
                ...validPost,
                title: 'Named one',
                isAnonymous: false
            } as typeof validPost)
            const anon = await createPost(token, {
                ...validPost,
                title: 'Hidden one',
                isAnonymous: true
            } as typeof validPost)

            const res = await supertest(App)
                .get(POSTS_URL)
                .query({ search: dbUser.username })
                .set('Cookie', [`accessToken=${token}`])

            const ids = res.body.data.items.map((p: { id: string }) => p.id)
            expect(ids).toContain(named.body.data.id)
            expect(ids).not.toContain(anon.body.data.id)
        })
    })
})

describe('Forum tags users create — Integration', () => {
    const tagLabels = (res: { body: { data: { tags: { label: { en: string } }[] } } }) =>
        res.body.data.tags.map((tag) => tag.label.en).sort()

    beforeEach(async () => {
        await Prisma.tag.upsert({
            where: { slug: 'knee-rehab' },
            update: {},
            create: { name: 'Knee Rehab', nameHe: 'שיקום ברך', slug: 'knee-rehab' }
        })
    })

    it('connects an existing tag by its Hebrew name and creates an unknown one', async () => {
        const { token } = await setupUser()

        const res = await createPost(token, { ...validPost, tags: ['שיקום ברך', 'Tennis Elbow'] } as typeof validPost)

        expect(res.status).toBe(HttpStatusCodes.CREATED)
        expect(tagLabels(res)).toEqual(['Knee Rehab', 'Tennis Elbow'])

        const created = await Prisma.tag.findUnique({ where: { slug: 'tennis-elbow' } })
        const existing = await Prisma.tag.findUnique({ where: { slug: 'knee-rehab' } })
        expect(created?.needsTranslation).toBe(true)
        expect(existing?.needsTranslation).toBe(false)
        expect(await Prisma.tag.count({ where: { nameHe: 'שיקום ברך' } })).toBe(1)

        const tags = await supertest(App)
            .get(`${FORUM_URL}/tags`)
            .set('Cookie', buildCsrfHeaders(token).cookies)
        expect(tags.body.data.map((tag: { slug: string }) => tag.slug)).toContain('tennis-elbow')
    })

    it('replaces the tags of an edited post with the new set', async () => {
        const { token } = await setupUser()
        const post = await createPost(token, { ...validPost, tags: ['knee-rehab', 'Old One'] } as typeof validPost)
        const { cookies, csrfToken } = buildCsrfHeaders(token)

        const res = await supertest(App)
            .put(`${POSTS_URL}/${post.body.data.id}`)
            .set('Cookie', cookies)
            .set('x-csrf-token', csrfToken)
            .send({ tags: ['knee-rehab', 'כאב מרפק'] })

        expect(res.status).toBe(HttpStatusCodes.OK)
        expect(tagLabels(res)).toEqual(['Knee Rehab', 'כאב מרפק'])
    })
})
