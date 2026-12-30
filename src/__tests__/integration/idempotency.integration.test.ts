import Csrf from 'csrf'
import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { IDEMPOTENCY_KEY_TTL_MS } from '../../constants/idempotency'
import { createToken } from '../../lib/authCrypto'
import { purgeExpiredIdempotencyKeys } from '../../services/idempotencyRetentionService'
import { sendEmail } from '../../utils/emailSender'
import Prisma from '../../utils/prismaClient'

const API = `/api/${serverConfig.apiVersion}`
const HEADER = 'Idempotency-Key'
// More than the connection pool holds, so a replay that needed a second
// connection inside its transaction would stall
const PARALLEL = 15

const csrfLib = new Csrf()

let counter = 0
const nextKey = () => `key-${Date.now()}-${++counter}`

const setupUser = async () => {
    const email = `repeat${++counter}@test.com`
    await supertest(App)
        .post(`${API}/auth/signup`)
        .send({
            firstName: 'Repeat',
            lastName: 'Tester',
            email,
            password: 'Password123!',
            acceptTerms: true,
            termsVersion: 'test',
            privacyVersion: 'test'
        })

    return Prisma.user.findUniqueOrThrow({ where: { email } })
}

type UserRow = Awaited<ReturnType<typeof setupUser>>

const post = (
    user: UserRow,
    path: string,
    body: object,
    key?: string
) => {
    const csrfSecret = csrfLib.secretSync()
    const request = supertest(App)
        .post(`${API}${path}`)
        .set('Cookie', [
            `accessToken=${createToken(user)}`,
            `_csrf=${csrfSecret}`
        ])
        .set('x-csrf-token', csrfLib.create(csrfSecret))

    if (key) request.set(HEADER, key)

    return request.send(body)
}

const newPost = {
    title: 'First steps',
    body: 'Walked to the park today',
    category: 'recovery'
}

const newGoal = { title: 'Walk again', category: 'physical' }

// Every create that accepts a key, with the table it writes
const creates = [
    ['post', async () => ({
        path: '/forum/posts',
        body: newPost,
        changed: { ...newPost, title: 'Other' },
        count: () => Prisma.post.count()
    })],
    ['reply', async (user: UserRow) => {
        const created = await post(
            user,
            '/forum/posts',
            newPost
        )

        return {
            path: `/forum/posts/${created.body.data.id}/replies`,
            body: { body: 'Well done' },
            changed: { body: 'Other' },
            count: () => Prisma.reply.count()
        }
    }],
    ['goal', async () => ({
        path: '/recovery-goals',
        body: newGoal,
        changed: { ...newGoal, title: 'Other' },
        count: () => Prisma.recoveryGoal.count()
    })],
    ['milestone', async (user: UserRow) => {
        const goal = await post(
            user,
            '/recovery-goals',
            newGoal
        )

        return {
            path: `/recovery-goals/${goal.body.data.id}/milestones`,
            body: { title: 'First step' },
            changed: { title: 'Other' },
            count: () => Prisma.milestone.count()
        }
    }],
    ['support ticket', async () => ({
        path: '/support/contact',
        body: { topic: 'feedback', message: 'Nice app' },
        changed: { topic: 'feedback', message: 'Other' },
        count: () => Prisma.supportTicket.count()
    })]
] as const

describe.each(creates)('Repeating a %s create', (_name, prepare) => {
    it('creates once for parallel requests with one key', async () => {
        const user = await setupUser()
        const { path, body, count } = await prepare(user)
        const key = nextKey()

        const responses = await Promise.all(
            Array.from({ length: PARALLEL }, () => post(
                user,
                path,
                body,
                key
            ))
        )

        const failures = responses
            .filter(({ status }) => status >= HttpStatusCodes.BAD_REQUEST)
            .map(({ status, body: { message } }) => `${status} ${message}`)
        expect(failures).toEqual([])
        const ids = responses.map(({ body: { data } }) =>
            data?.id ?? data?.[0]?.id ?? null)
        expect(new Set(ids).size).toBe(1)
        await expect(count()).resolves.toBe(1)
    })

    it('refuses the same key with different content', async () => {
        const user = await setupUser()
        const { path, body, changed, count } = await prepare(user)
        const key = nextKey()

        await post(
            user,
            path,
            body,
            key
        )
        const second = await post(
            user,
            path,
            changed,
            key
        )

        expect(second.status).toBe(HttpStatusCodes.CONFLICT)
        await expect(count()).resolves.toBe(1)
    })

    it('still creates each time without a key', async () => {
        const user = await setupUser()
        const { path, body, count } = await prepare(user)

        await post(user, path, body)
        await post(user, path, body)

        await expect(count()).resolves.toBe(2)
    })
})

describe('Idempotency keys', () => {
    it('emails support once per key', async () => {
        const user = await setupUser()
        const key = nextKey()
        jest.mocked(sendEmail).mockClear()
        const body = { topic: 'feedback', message: 'Nice app' }

        await post(
            user,
            '/support/contact',
            body,
            key
        )
        await post(
            user,
            '/support/contact',
            body,
            key
        )

        expect(sendEmail).toHaveBeenCalledTimes(1)
    })

    it('sends the email on a repeat when the first one failed', async () => {
        const user = await setupUser()
        const key = nextKey()
        const body = { topic: 'feedback', message: 'Nice app' }
        jest.mocked(sendEmail).mockClear()
        jest.mocked(sendEmail).mockRejectedValueOnce(new Error('mail down'))
        const send = () => post(
            user,
            '/support/contact',
            body,
            key
        )

        const first = await send()
        const second = await send()

        expect(first.status).toBeGreaterThanOrEqual(HttpStatusCodes.BAD_REQUEST)
        expect(second.status).toBe(HttpStatusCodes.OK)
        expect(sendEmail).toHaveBeenCalledTimes(2)
        await expect(Prisma.supportTicket.count()).resolves.toBe(1)
    })

    it('belongs to one user', async () => {
        const key = nextKey()

        await post(
            await setupUser(),
            '/forum/posts',
            newPost,
            key
        )
        await post(
            await setupUser(),
            '/forum/posts',
            newPost,
            key
        )

        await expect(Prisma.post.count()).resolves.toBe(2)
    })

    it('is forgotten after a day', async () => {
        const user = await setupUser()
        const key = nextKey()
        await post(
            user,
            '/forum/posts',
            newPost,
            key
        )
        await Prisma.idempotencyKey.updateMany({
            data: { createdAt: new Date(Date.now() - IDEMPOTENCY_KEY_TTL_MS - 1) }
        })

        await post(
            user,
            '/forum/posts',
            newPost,
            key
        )

        await expect(Prisma.post.count()).resolves.toBe(2)

        await Prisma.idempotencyKey.updateMany({
            data: { createdAt: new Date(0) }
        })
        await purgeExpiredIdempotencyKeys()

        await expect(Prisma.idempotencyKey.count()).resolves.toBe(0)
    })
})
