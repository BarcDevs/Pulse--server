import supertest from 'supertest'

import { chatConfig, serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { prismaMock } from '../setup/jestSetup'
import {
    createAuthenticatedRequest,
    createMockUser,
    withBearerAuth,
    withCsrfAuth
} from '../setup/testSetup'

const base = `/api/${serverConfig.apiVersion}/chat`
const conversationId = '3f2b8c1e-9a4d-4e6b-8f10-2c7d5a9e1b34'

const jsonResponse = (status: number, body?: unknown) =>
    new Response(
        body === undefined ? null : JSON.stringify(body),
        { status }
    )

const fetchMock = jest.fn()

const lastCall = () => {
    const [url, init] = fetchMock.mock.calls[0]

    return { url: String(url), init: init as RequestInit }
}

describe('chat routes', () => {
    const mockUser = createMockUser()

    beforeEach(() => {
        chatConfig.url = 'http://chat:8080'
        chatConfig.apiVersion = 'v1'
        chatConfig.internalApiKey = 'test-key'
        fetchMock.mockReset()
        global.fetch = fetchMock
        prismaMock.user.findUnique.mockResolvedValue(mockUser as never)
        prismaMock.profile.findUnique
            .mockResolvedValue({ location: 'Haifa, Israel' } as never)
    })

    const send = (body: object) => {
        const {
            token,
            csrfSecret,
            csrfToken
        } = createAuthenticatedRequest(mockUser)

        return withCsrfAuth(
            supertest(App).post(`${base}/messages`),
            token,
            csrfSecret,
            csrfToken
        ).send(body)
    }

    const deleteAs = (path: string) => {
        const {
            token,
            csrfSecret,
            csrfToken
        } = createAuthenticatedRequest(mockUser)

        return withCsrfAuth(
            supertest(App).delete(path),
            token,
            csrfSecret,
            csrfToken
        )
    }

    const patchAs = (path: string, body: object) => {
        const {
            token,
            csrfSecret,
            csrfToken
        } = createAuthenticatedRequest(mockUser)

        return withCsrfAuth(
            supertest(App).patch(path),
            token,
            csrfSecret,
            csrfToken
        ).send(body)
    }

    const postAs = (path: string, body: object) => {
        const {
            token,
            csrfSecret,
            csrfToken
        } = createAuthenticatedRequest(mockUser)

        return withCsrfAuth(
            supertest(App).post(path),
            token,
            csrfSecret,
            csrfToken
        ).send(body)
    }

    const getAs = (path: string) => {
        const { token } = createAuthenticatedRequest(mockUser)

        return withBearerAuth(supertest(App).get(path), token)
    }

    describe('POST /messages', () => {
        const body = { content: 'hello', locale: 'en' }

        it('forwards to the chat service and answers 202 in camelCase', async () => {
            fetchMock.mockResolvedValue(jsonResponse(202, {
                conversation_id: conversationId,
                message_id: 'm-1',
                status: 'accepted'
            }))

            const response = await send(body)
            const { url, init } = lastCall()

            expect(response.status).toBe(HttpStatusCodes.ACCEPTED)
            expect(response.body.data).toEqual({
                conversationId,
                messageId: 'm-1',
                status: 'accepted'
            })
            expect(url).toBe(
                `http://chat:8080/api/${chatConfig.apiVersion}/chat/messages`
            )
            expect(init.headers).toMatchObject({
                'X-Internal-API-Key': 'test-key',
                'X-User-ID': mockUser.id
            })
            expect(JSON.parse(init.body as string)).toEqual({
                conversation_id: null,
                content: 'hello',
                context: {
                    checkin_summary: null,
                    locale: 'en',
                    location: 'Haifa, Israel',
                    profile: { first_name: mockUser.firstName }
                }
            })
        })

        it('cuts a first name longer than the chat service accepts', async () => {
            prismaMock.user.findUnique.mockResolvedValue({
                ...mockUser,
                firstName: 'א'.repeat(150)
            } as never)
            fetchMock.mockResolvedValue(jsonResponse(202, {
                conversation_id: conversationId,
                message_id: 'm-1',
                status: 'accepted'
            }))

            await send(body)

            const sent = JSON.parse(lastCall().init.body as string)

            expect(sent.context.profile.first_name).toHaveLength(100)
        })

        it('sends a check-in summary, without notes when notes are not shared', async () => {
            prismaMock.profile.findUnique.mockImplementation(((args: {
                select?: { shareNotesWithAI?: boolean, location?: boolean }
            }) => Promise.resolve(
                args.select?.shareNotesWithAI
                    ? { shareNotesWithAI: false }
                    : { id: 'profile-id', location: 'Haifa, Israel' }
            )) as never)
            prismaMock.dailyCheckIn.findMany.mockResolvedValue([{
                id: 'c1',
                profileId: 'profile-id',
                checkInDate: new Date('2026-11-24T00:00:00.000Z'),
                moodScore: 7,
                painLevel: 3,
                activities: ['walking'],
                notes: 'private words',
                createdAt: new Date(),
                updatedAt: null,
                insights: []
            }] as never)
            fetchMock.mockResolvedValue(jsonResponse(202, {
                conversation_id: conversationId,
                message_id: 'm-1',
                status: 'accepted'
            }))

            await send(body)

            const sent = JSON.parse(lastCall().init.body as string)

            expect(sent.context.checkin_summary)
                .toContain('Check-ins in the last 7 days: 1.')
            expect(sent.context.checkin_summary).not.toContain('private words')
        })

        it('still sends the message when the summary cannot be built', async () => {
            prismaMock.dailyCheckIn.findMany.mockRejectedValue(new Error('db'))
            fetchMock.mockResolvedValue(jsonResponse(202, {
                conversation_id: conversationId,
                message_id: 'm-1',
                status: 'accepted'
            }))

            const response = await send(body)

            expect(response.status).toBe(HttpStatusCodes.ACCEPTED)
            expect(
                JSON.parse(lastCall().init.body as string)
                    .context.checkin_summary
            ).toBeNull()
        })

        it('forwards a valid Idempotency-Key and rejects a bad one', async () => {
            fetchMock.mockResolvedValue(jsonResponse(202, {
                conversation_id: conversationId,
                message_id: 'm-1',
                status: 'accepted'
            }))

            const ok = await send(body).set('Idempotency-Key', 'key_123-abc')

            expect(ok.status).toBe(HttpStatusCodes.ACCEPTED)
            expect(lastCall().init.headers).toMatchObject({
                'Idempotency-Key': 'key_123-abc'
            })

            fetchMock.mockClear()
            const tooLong = await send(body)
                .set('Idempotency-Key', 'x'.repeat(65))
            const badChars = await send(body)
                .set('Idempotency-Key', 'no spaces allowed')

            expect(tooLong.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(badChars.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })

        it('rejects an empty message without calling the service', async () => {
            const response = await send({ content: '  ', locale: 'en' })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })

        it('answers 401 without a session', async () => {
            const response = await supertest(App)
                .post(`${base}/messages`)
                .send(body)

            expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })

        it('turns an upstream 401 into 502, never into a user error', async () => {
            fetchMock.mockResolvedValue(jsonResponse(401))

            const response = await send(body)

            expect(response.status).toBe(HttpStatusCodes.BAD_GATEWAY)
        })

        it('turns an unreachable service into 503', async () => {
            fetchMock.mockRejectedValue(new Error('ECONNREFUSED'))

            const response = await send(body)

            expect(response.status)
                .toBe(HttpStatusCodes.SERVICE_UNAVAILABLE)
        })

        it('answers 503 when chat is off', async () => {
            chatConfig.url = ''

            const response = await send(body)

            expect(response.status)
                .toBe(HttpStatusCodes.SERVICE_UNAVAILABLE)
            expect(fetchMock).not.toHaveBeenCalled()
        })
    })

    describe('GET /conversations', () => {
        it('maps the page to camelCase', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, {
                items: [{
                    id: conversationId,
                    title: 'Hi',
                    updated_at: '2026-11-24T10:00:00Z'
                }],
                next_cursor: 'c2'
            }))

            const response = await getAs(`${base}/conversations?limit=5`)

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(response.body.data).toEqual({
                items: [{
                    id: conversationId,
                    title: 'Hi',
                    updatedAt: '2026-11-24T10:00:00Z',
                    locale: 'he'
                }],
                nextCursor: 'c2'
            })
            expect(lastCall().url).toContain('limit=5')
        })
    })

    describe('GET /conversations/:id/messages', () => {
        const upstreamMessage = (suggestions?: string[] | null) => ({
            id: 'm1',
            role: 'assistant',
            content: 'Hi',
            status: 'complete',
            created_at: '2026-12-01T10:00:00Z',
            ...(suggestions === undefined ? {} : { suggestions })
        })

        const readMessage = async (suggestions?: string[] | null) => {
            fetchMock.mockResolvedValue(jsonResponse(200, {
                items: [upstreamMessage(suggestions)],
                next_cursor: null
            }))

            const response = await getAs(
                `${base}/conversations/${conversationId}/messages`
            )

            return response.body.data.items[0]
        }

        it('keeps the optional suggestions of an assistant message', async () => {
            expect(await readMessage(['Try grounding', 'Sleep tips']))
                .toEqual({
                    id: 'm1',
                    role: 'assistant',
                    content: 'Hi',
                    status: 'complete',
                    createdAt: '2026-12-01T10:00:00Z',
                    fallbackUsed: false,
                    isSummary: false,
                    suggestions: ['Try grounding', 'Sleep tips']
                })
        })

        it('tells the client when the fallback model wrote the reply', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, {
                items: [{ ...upstreamMessage(), fallback_used: true }],
                next_cursor: null
            }))

            const response = await getAs(
                `${base}/conversations/${conversationId}/messages`
            )

            expect(response.body.data.items[0].fallbackUsed).toBe(true)
        })

        it('leaves the key out when the suggestions are null or empty', async () => {
            expect(await readMessage(null)).not.toHaveProperty('suggestions')
            expect(await readMessage([])).not.toHaveProperty('suggestions')
            expect(await readMessage()).not.toHaveProperty('suggestions')
        })

        it('passes an upstream 404 through', async () => {
            fetchMock.mockResolvedValue(jsonResponse(404, {
                error: { code: 'not_found', message: 'x', request_id: 'r' }
            }))

            const response = await getAs(
                `${base}/conversations/${conversationId}/messages`
            )

            expect(response.status).toBe(HttpStatusCodes.NOT_FOUND)
        })

        it('rejects a malformed conversation id', async () => {
            const response = await getAs(
                `${base}/conversations/not-a-uuid/messages`
            )

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })
    })

    describe('PATCH /conversations/:id', () => {
        it('renames the conversation and returns it', async () => {
            fetchMock.mockResolvedValue(jsonResponse(200, {
                id: conversationId,
                title: 'Sleep',
                updated_at: '2026-01-01T00:00:00Z'
            }))

            const response = await patchAs(
                `${base}/conversations/${conversationId}`,
                { title: '  Sleep  ' }
            )
            const { init } = lastCall()

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(init.method).toBe('PATCH')
            expect(init.body).toBe(JSON.stringify({ title: 'Sleep' }))
            expect(response.body.data).toEqual({
                id: conversationId,
                title: 'Sleep',
                updatedAt: '2026-01-01T00:00:00Z',
                locale: 'he'
            })
        })

        it('rejects an empty or too long title before calling the chat service', async () => {
            const url = `${base}/conversations/${conversationId}`
            const empty = await patchAs(url, { title: '   ' })
            const long = await patchAs(url, { title: 'x'.repeat(61) })

            expect(empty.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(long.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })
    })

    describe('POST /conversations/:id/continue', () => {
        it('returns the new conversation in the asked language', async () => {
            fetchMock.mockResolvedValue(jsonResponse(201, {
                id: conversationId,
                title: 'Sleep',
                updated_at: '2026-01-01T00:00:00Z',
                locale: 'en'
            }))

            const response = await postAs(
                `${base}/conversations/${conversationId}/continue`,
                { locale: 'en' }
            )
            const { url, init } = lastCall()

            expect(response.status).toBe(HttpStatusCodes.CREATED)
            expect(url).toContain(`/conversations/${conversationId}/continue`)
            expect(init.body).toBe(JSON.stringify({ locale: 'en' }))
            expect(response.body.data.locale).toBe('en')
        })

        it('rejects an unknown language before calling the chat service', async () => {
            const response = await postAs(
                `${base}/conversations/${conversationId}/continue`,
                { locale: 'fr' }
            )

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })
    })

    describe('DELETE /conversations/:id', () => {
        it('deletes the conversation in the chat service for this user', async () => {
            fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

            const response = await deleteAs(
                `${base}/conversations/${conversationId}`
            )
            const { url, init } = lastCall()

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(init.method).toBe('DELETE')
            expect(url).toBe(
                `http://chat:8080/api/${chatConfig.apiVersion}/chat/conversations/${conversationId}`
            )
            expect(init.headers).toMatchObject({
                'X-User-ID': mockUser.id
            })
        })

        it('passes an upstream 404 through', async () => {
            fetchMock.mockResolvedValue(jsonResponse(404, {
                error: { code: 'not_found', message: 'x', request_id: 'r' }
            }))

            const response = await deleteAs(
                `${base}/conversations/${conversationId}`
            )

            expect(response.status).toBe(HttpStatusCodes.NOT_FOUND)
        })

        it('rejects a malformed conversation id before calling the chat service', async () => {
            const response = await deleteAs(`${base}/conversations/not-a-uuid`)

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        })
    })
})
