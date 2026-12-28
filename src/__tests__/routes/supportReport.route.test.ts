import supertest from 'supertest'

import { emailConfig, serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import {
    supportDiagnosticsMaxBytes,
    supportDiagnosticsMaxEntries,
    supportDiagnosticsMaxStringLength,
    supportPagePathMaxLength,
    supportScreenshotMaxBytes
} from '../../constants/support/supportReport'
import { supportRateLimiter } from '../../middlewares/rateLimiting'
import { sendEmail } from '../../utils/emailSender'
import logger from '../../utils/logger'
import { prismaMock } from '../setup/jestSetup'
import {
    createAuthenticatedRequest,
    createMockUser,
    withBearerAuth,
    withCsrfAuth
} from '../setup/testSetup'

const endpoint = `/api/${serverConfig.apiVersion}/support/report`
const idempotencyHeader = 'Idempotency-Key'
const idempotencyKey = 'report-key-1'

const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const jpegBytes = [0xff, 0xd8, 0xff, 0xe0]

const pngFile = (size = 64) =>
    Buffer.concat([
        Buffer.from(pngBytes),
        Buffer.alloc(size - pngBytes.length, 1)
    ])

const jpegFile = () =>
    Buffer.concat([Buffer.from(jpegBytes), Buffer.alloc(60, 2)])

const webpFile = () =>
    Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.alloc(4, 3),
        Buffer.from('WEBP'),
        Buffer.alloc(40, 4)
    ])

const validFields = {
    message: 'The page stays blank after I log in'
}

type Fields = Record<string, string>

type SendOptions = {
    fields?: Fields
    file?: Buffer
    filename?: string
    contentType?: string
    fileField?: string
    key?: string | null
}

const send = ({
    fields = validFields,
    file,
    filename = 'shot.png',
    contentType = 'image/png',
    fileField = 'screenshot',
    key = idempotencyKey
}: SendOptions = {}) => {
    const user = createMockUser()
    prismaMock.user.findUnique.mockResolvedValue(user as never)
    const { token, csrfSecret, csrfToken } = createAuthenticatedRequest(user)
    const request = withCsrfAuth(
        supertest(App).post(endpoint),
        token,
        csrfSecret,
        csrfToken
    )

    if (key) request.set(idempotencyHeader, key)

    Object.entries(fields).forEach(([name, value]) =>
        request.field(name, value))

    if (file) request.attach(fileField, file, { filename, contentType })

    return request
}

const attachmentNames = (): string[] =>
    ((sendEmail as jest.Mock).mock.calls[0][5] as { filename: string }[])
        .map(({ filename }) => filename)

describe(`POST ${endpoint}`, () => {
    beforeEach(() => {
        prismaMock.supportTicket.create.mockResolvedValue({
            id: 'ticket-1',
            emailedAt: null
        } as never)
        prismaMock.idempotencyKey.createMany
            .mockResolvedValue({ count: 1 })
    })

    describe('with a screenshot', () => {
        it('stores the ticket with the attachment before emailing support', async () => {
            const file = pngFile()

            const response = await send({
                file,
                fields: {
                    ...validFields,
                    pagePath: '/goals',
                    viewport: '390x844',
                    locale: 'he'
                }
            })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.supportTicket.create).toHaveBeenCalledTimes(1)
            const { data } = prismaMock.supportTicket.create
                .mock.calls[0][0]
            expect(data).toMatchObject({
                topic: 'technical',
                message: validFields.message,
                senderEmail: 'test@test.com',
                userId: 'test-user-id-123',
                attachment: {
                    create: {
                        filename: 'screenshot.png',
                        contentType: 'image/png',
                        data: file
                    }
                }
            })
            expect(
                prismaMock.supportTicket.create.mock.invocationCallOrder[0]
            ).toBeLessThan(
                (sendEmail as jest.Mock).mock.invocationCallOrder[0]
            )
        })

        it('emails the screenshot and diagnostics.json to support', async () => {
            const file = pngFile()

            await send({
                file,
                fields: {
                    ...validFields,
                    pagePath: '/goals',
                    diagnostics: JSON.stringify({ browser: 'Safari 18' })
                }
            })

            expect(sendEmail).toHaveBeenCalledTimes(1)
            const [to, subject, text, html, replyTo, attachments] =
                (sendEmail as jest.Mock).mock.calls[0]
            expect(to).toBe(emailConfig.supportEmail)
            expect(subject).toBe('[Pulse support] technical')
            expect(text).toContain('Ticket: ticket-1')
            expect(text).toContain(validFields.message)
            expect(html).toBeUndefined()
            expect(replyTo).toBe('test@test.com')
            expect(attachments).toHaveLength(2)
            expect(attachments[0]).toMatchObject({
                filename: 'screenshot.png',
                content: file,
                contentType: 'image/png'
            })
            expect(attachments[1]).toMatchObject({
                filename: 'diagnostics.json',
                contentType: 'application/json'
            })
            expect(String(attachments[1].content))
                .toContain('Safari 18')
            expect(prismaMock.supportTicket.update).toHaveBeenCalledWith({
                where: { id: 'ticket-1' },
                data: { emailedAt: expect.any(Date) }
            })
        })

        it.each([
            ['image/jpeg', 'screenshot.jpg', jpegFile],
            ['image/webp', 'screenshot.webp', webpFile]
        ])('names and types a %s file by its bytes', async (
            contentType,
            filename,
            makeFile
        ) => {
            const response = await send({
                file: makeFile(),
                filename: 'whatever.bin',
                contentType: 'application/octet-stream'
            })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.supportTicket.create.mock.calls[0][0].data)
                .toMatchObject({
                    attachment: {
                        create: { filename, contentType }
                    }
                })
        })

        it('accepts a file of exactly the size limit', async () => {
            const response = await send({
                file: pngFile(supportScreenshotMaxBytes)
            })

            expect(response.status).toBe(HttpStatusCodes.OK)
        })
    })

    describe('without a screenshot', () => {
        it('stores no attachment and emails only the diagnostics', async () => {
            const response = await send({
                fields: {
                    ...validFields,
                    diagnostics: JSON.stringify({ browser: 'Safari 18' })
                }
            })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.supportTicket.create.mock.calls[0][0].data)
                .not.toHaveProperty('attachment')
            expect(attachmentNames()).toEqual(['diagnostics.json'])
        })
    })

    describe('without diagnostics', () => {
        it('stores no diagnostics and attaches only the screenshot', async () => {
            const response = await send({ file: pngFile() })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.supportTicket.create.mock.calls[0][0].data)
                .not.toHaveProperty('diagnostics')
            expect(attachmentNames()).toEqual(['screenshot.png'])
        })

        it('sends the message alone with no attachments', async () => {
            const response = await send()

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(attachmentNames()).toEqual([])
        })
    })

    describe('stored diagnostics', () => {
        it('are scrubbed of emails, tokens and long numbers in the ticket and the email', async () => {
            const token = 'a'.repeat(40)
            const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop'

            await send({
                fields: {
                    ...validFields,
                    pagePath: `/reset?token=${token}`,
                    diagnostics: JSON.stringify({
                        note: 'mail me at person@example.com',
                        card: 'call 050-123-4567 or 1234567890123',
                        nested: { jwt, list: [`Bearer ${token}`] },
                        count: 7
                    })
                }
            })

            const stored = JSON.stringify(
                prismaMock.supportTicket.create.mock.calls[0][0].data
                    .diagnostics
            )
            const emailed = String(
                (sendEmail as jest.Mock).mock.calls[0][5][0].content
            )

            ;[stored, emailed].forEach((value) => {
                expect(value).not.toContain('person@example.com')
                expect(value).not.toContain(token)
                expect(value).not.toContain(jwt)
                expect(value).not.toContain('1234567890123')
                expect(value).not.toContain('050-123-4567')
                expect(value).toContain('[email]')
                expect(value).toContain('[token]')
                expect(value).toContain('[number]')
            })
            expect(stored).toContain('"count":7')
        })
    })

    describe('authentication', () => {
        it('answers 401 when signed out', async () => {
            const response = await supertest(App)
                .post(endpoint)
                .set(idempotencyHeader, idempotencyKey)
                .field('message', validFields.message)

            expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
            expect(sendEmail).not.toHaveBeenCalled()
        })

        it('answers 401 without a CSRF token', async () => {
            const user = createMockUser()
            prismaMock.user.findUnique.mockResolvedValue(user as never)
            const { token } = createAuthenticatedRequest(user)

            const response = await withBearerAuth(
                supertest(App).post(endpoint),
                token
            )
                .set(idempotencyHeader, idempotencyKey)
                .field('message', validFields.message)

            expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
            expect(sendEmail).not.toHaveBeenCalled()
        })

        it('runs the support rate limiter', async () => {
            await send()

            expect(supportRateLimiter).toHaveBeenCalled()
        })
    })

    describe('too large', () => {
        it('answers 413 for a screenshot over the size limit', async () => {
            const response = await send({
                file: pngFile(supportScreenshotMaxBytes + 1)
            })

            expect(response.status)
                .toBe(HttpStatusCodes.PAYLOAD_TOO_LARGE)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
            expect(sendEmail).not.toHaveBeenCalled()
        })

        it('answers 413 for diagnostics over the size limit', async () => {
            const response = await send({
                fields: {
                    ...validFields,
                    diagnostics: JSON.stringify({
                        blob: 'x'.repeat(supportDiagnosticsMaxBytes)
                    })
                }
            })

            expect(response.status)
                .toBe(HttpStatusCodes.PAYLOAD_TOO_LARGE)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
        })

        it('answers 400, not a diagnostics error, for an oversized message', async () => {
            const response = await send({
                fields: {
                    ...validFields,
                    message: 'x'.repeat(supportDiagnosticsMaxBytes + 1)
                }
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(JSON.stringify(response.body)).not.toMatch(/iagnostics/)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
        })

        it('answers 400 for a diagnostics key over the key limit', async () => {
            const response = await send({
                fields: {
                    ...validFields,
                    diagnostics: JSON.stringify({ ['k'.repeat(65)]: 1 })
                }
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
        })

        it('answers 400 when more text fields than the form has are sent', async () => {
            const extra = Object.fromEntries(
                Array.from({ length: 20 }, (_, index) => [`extra${index}`, 'x'])
            )
            const response = await send({
                fields: { ...validFields, ...extra }
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
        })
    })

    describe('invalid input', () => {
        it('answers 400 for a text file posing as an image', async () => {
            const response = await send({
                file: Buffer.from('not an image at all, just text'),
                filename: 'shot.png',
                contentType: 'image/png'
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
        })

        it('answers 400 for a file in the wrong field', async () => {
            const response = await send({
                file: pngFile(),
                fileField: 'file'
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        })

        it.each([
            ['an empty message', { message: '   ' }],
            ['a missing message', {}],
            ['a message over 2000 characters', { message: 'x'.repeat(2001) }],
            ['broken diagnostics JSON', {
                ...validFields,
                diagnostics: '{"broken":'
            }],
            ['diagnostics that are not an object', {
                ...validFields,
                diagnostics: '[1,2]'
            }],
            ['too many diagnostics entries', {
                ...validFields,
                diagnostics: JSON.stringify(Object.fromEntries(
                    Array.from(
                        { length: supportDiagnosticsMaxEntries + 1 },
                        (_, index) => [`key${index}`, index]
                    )
                ))
            }],
            ['a diagnostics string that is too long', {
                ...validFields,
                diagnostics: JSON.stringify({
                    text: 'x'.repeat(supportDiagnosticsMaxStringLength + 1)
                })
            }],
            ['a page path without a leading slash', {
                ...validFields,
                pagePath: 'goals'
            }],
            ['a page path that is too long', {
                ...validFields,
                pagePath: `/${'p'.repeat(supportPagePathMaxLength)}`
            }]
        ])('answers 400 for %s and stores nothing', async (_name, fields) => {
            const response = await send({ fields })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
            expect(sendEmail).not.toHaveBeenCalled()
        })
    })

    describe('Idempotency-Key', () => {
        it('answers 400 without the header and stores nothing', async () => {
            const response = await send({ key: null })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.supportTicket.create).not.toHaveBeenCalled()
            expect(sendEmail).not.toHaveBeenCalled()
        })

        it('claims the key in the same transaction as the ticket', async () => {
            await send({ file: pngFile() })

            expect(prismaMock.$transaction).toHaveBeenCalledTimes(1)
            expect(prismaMock.idempotencyKey.createMany)
                .toHaveBeenCalledTimes(1)
            expect(prismaMock.idempotencyKey.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: { resourceId: 'ticket-1' }
                })
            )
        })

        it('uses a different payload hash for a different file under one key', async () => {
            await send({ file: pngFile() })
            await send({ file: jpegFile(), contentType: 'image/jpeg' })

            const hashes = prismaMock.idempotencyKey.createMany.mock.calls
                .map(([args]) => (args!.data as { payloadHash: string }[])[0]
                    .payloadHash)
            expect(hashes).toHaveLength(2)
            expect(hashes[0]).not.toBe(hashes[1])
        })
    })

    describe('email failure', () => {
        it('answers 500, keeps the ticket and logs the ticket id only', async () => {
            const errorSpy = jest.spyOn(logger, 'error')
            ;(sendEmail as jest.Mock)
                .mockRejectedValueOnce(new Error('smtp down'))

            const response = await send({
                file: pngFile(),
                fields: {
                    ...validFields,
                    diagnostics: JSON.stringify({ secret: 'do-not-log' })
                }
            })

            expect(response.status)
                .toBe(HttpStatusCodes.INTERNAL_SERVER_ERROR)
            expect(prismaMock.supportTicket.create).toHaveBeenCalledTimes(1)
            expect(prismaMock.supportTicket.delete).not.toHaveBeenCalled()
            const logged = JSON.stringify(errorSpy.mock.calls)
            expect(logged).toContain('ticket-1')
            expect(logged).not.toContain(validFields.message)
            expect(logged).not.toContain('do-not-log')
            expect(logged).not.toContain('test@test.com')
            errorSpy.mockRestore()
        })
    })
})
