import Csrf from 'csrf'
import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { supportAttachmentRetentionMs } from '../../constants/support/supportReport'
import { dayInMs } from '../../constants/time'
import { createToken } from '../../lib/authCrypto'
import { purgeExpiredSupportAttachments } from '../../services/supportAttachmentRetentionService'
import { sendEmail } from '../../utils/emailSender'
import Prisma from '../../utils/prismaClient'

const API = `/api/${serverConfig.apiVersion}`
const REPORT_URL = `${API}/support/report`
const TICKETS_URL = `${API}/support/tickets`

const csrfLib = new Csrf()

let counter = 0
const nextKey = () => `report-${Date.now()}-${++counter}`

const pngFile = (fill: number) =>
    Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(120, fill)
    ])

const setupUser = async (role: 'USER' | 'ADMIN' = 'USER') => {
    const email = `reporter${++counter}@test.com`
    await supertest(App)
        .post(`${API}/auth/signup`)
        .send({
            firstName: 'Report',
            lastName: 'Tester',
            email,
            password: 'Password123!',
            acceptTerms: true,
            termsVersion: 'test',
            privacyVersion: 'test'
        })

    return Prisma.user.update({
        where: { email },
        data: { role }
    })
}

type UserRow = Awaited<ReturnType<typeof setupUser>>

const report = (
    user: UserRow,
    key: string,
    file: Buffer | null,
    diagnostics = { browser: 'Safari 18', mail: 'me@test.com' }
) => {
    const csrfSecret = csrfLib.secretSync()
    const request = supertest(App)
        .post(REPORT_URL)
        .set('Cookie', [
            `accessToken=${createToken(user)}`,
            `_csrf=${csrfSecret}`
        ])
        .set('x-csrf-token', csrfLib.create(csrfSecret))
        .set('Idempotency-Key', key)
        .field('message', 'The page stays blank')
        .field('pagePath', '/goals')
        .field('diagnostics', JSON.stringify(diagnostics))

    return file
        ? request.attach('screenshot', file, {
            filename: 'a.png',
            contentType: 'image/png'
        })
        : request
}

const ago = (ms: number) => new Date(Date.now() - ms)

describe('Support report - Integration', () => {
    beforeEach(() => {
        jest.clearAllMocks()
    })

    it('stores the ticket, the attachment and the scrubbed diagnostics, and emails both files', async () => {
        const user = await setupUser()
        const file = pngFile(7)

        const response = await report(user, nextKey(), file)

        expect(response.status).toBe(HttpStatusCodes.OK)
        const ticket = await Prisma.supportTicket.findFirstOrThrow({
            include: { attachment: true }
        })
        expect(ticket).toMatchObject({
            topic: 'technical',
            senderEmail: user.email,
            userId: user.id
        })
        expect(JSON.stringify(ticket.diagnostics)).not.toContain('me@test.com')
        expect(JSON.stringify(ticket.diagnostics)).toContain('Safari 18')
        expect(ticket.emailedAt).not.toBeNull()
        expect(ticket.attachment).toMatchObject({
            filename: 'screenshot.png',
            contentType: 'image/png'
        })
        expect(Buffer.from(ticket.attachment!.data).equals(file)).toBe(true)
        expect(sendEmail).toHaveBeenCalledTimes(1)
    })

    it('creates one ticket, one attachment and one email for a double submit', async () => {
        const user = await setupUser()
        const key = nextKey()
        const file = pngFile(7)

        const first = await report(user, key, file)
        const second = await report(user, key, file)

        expect(first.status).toBe(HttpStatusCodes.OK)
        expect(second.status).toBe(HttpStatusCodes.OK)
        await expect(Prisma.supportTicket.count()).resolves.toBe(1)
        await expect(Prisma.supportTicketAttachment.count()).resolves.toBe(1)
        expect(sendEmail).toHaveBeenCalledTimes(1)
    })

    it('answers 409 for the same key with a different file', async () => {
        const user = await setupUser()
        const key = nextKey()

        await report(user, key, pngFile(7))
        const second = await report(user, key, pngFile(8))

        expect(second.status).toBe(HttpStatusCodes.CONFLICT)
        await expect(Prisma.supportTicket.count()).resolves.toBe(1)
        await expect(Prisma.supportTicketAttachment.count()).resolves.toBe(1)
        expect(sendEmail).toHaveBeenCalledTimes(1)
    })

    it('sends the email on the repeat when the first email failed', async () => {
        const user = await setupUser()
        const key = nextKey()
        ;(sendEmail as jest.Mock)
            .mockRejectedValueOnce(new Error('smtp down'))

        const first = await report(user, key, pngFile(7))
        const second = await report(user, key, pngFile(7))

        expect(first.status).toBe(HttpStatusCodes.INTERNAL_SERVER_ERROR)
        expect(second.status).toBe(HttpStatusCodes.OK)
        await expect(Prisma.supportTicket.count()).resolves.toBe(1)
        expect(sendEmail).toHaveBeenCalledTimes(2)
    })

    it('answers 400 without the key and stores nothing', async () => {
        const user = await setupUser()
        const csrfSecret = csrfLib.secretSync()

        const response = await supertest(App)
            .post(REPORT_URL)
            .set('Cookie', [
                `accessToken=${createToken(user)}`,
                `_csrf=${csrfSecret}`
            ])
            .set('x-csrf-token', csrfLib.create(csrfSecret))
            .field('message', 'The page stays blank')

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        await expect(Prisma.supportTicket.count()).resolves.toBe(0)
    })

    it('deletes the attachment with its ticket', async () => {
        const user = await setupUser()
        await report(user, nextKey(), pngFile(7))
        const ticket = await Prisma.supportTicket.findFirstOrThrow()

        await Prisma.supportTicket.delete({ where: { id: ticket.id } })

        await expect(Prisma.supportTicketAttachment.count()).resolves.toBe(0)
    })

    it('keeps the diagnostics and the attachment out of the admin responses', async () => {
        const admin = await setupUser('ADMIN')
        await report(admin, nextKey(), pngFile(7))
        const ticket = await Prisma.supportTicket.findFirstOrThrow()
        const cookie = [`accessToken=${createToken(admin)}`]

        const list = await supertest(App).get(TICKETS_URL).set('Cookie', cookie)
        const detail = await supertest(App)
            .get(`${TICKETS_URL}/${ticket.id}`)
            .set('Cookie', cookie)

        expect(list.status).toBe(HttpStatusCodes.OK)
        expect(detail.status).toBe(HttpStatusCodes.OK)
        ;[list, detail].forEach(({ body }) => {
            const text = JSON.stringify(body)
            expect(text).not.toContain('diagnostics')
            expect(text).not.toContain('attachment')
            expect(text).not.toContain('Safari')
        })
    })

    describe('attachment retention', () => {
        const createWithAttachment = (createdAt: Date) =>
            Prisma.supportTicket.create({
                data: {
                    topic: 'technical',
                    message: 'Screenshot attached',
                    senderEmail: 'visitor@test.com',
                    attachment: {
                        create: {
                            filename: 'screenshot.png',
                            contentType: 'image/png',
                            data: pngFile(1),
                            createdAt
                        }
                    }
                },
                include: { attachment: true }
            })

        it('deletes a 91-day-old attachment, keeps its ticket and keeps an 89-day-old one', async () => {
            const old = await createWithAttachment(
                ago(supportAttachmentRetentionMs + dayInMs)
            )
            const recent = await createWithAttachment(
                ago(supportAttachmentRetentionMs - dayInMs)
            )

            const count = await purgeExpiredSupportAttachments()

            expect(count).toBe(1)
            await expect(
                Prisma.supportTicketAttachment.findUnique({
                    where: { id: old.attachment!.id }
                })
            ).resolves.toBeNull()
            await expect(
                Prisma.supportTicket.findUnique({ where: { id: old.id } })
            ).resolves.not.toBeNull()
            await expect(
                Prisma.supportTicketAttachment.findUnique({
                    where: { id: recent.attachment!.id }
                })
            ).resolves.not.toBeNull()
        })
    })
})
