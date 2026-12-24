import supertest from 'supertest'

import { chatConfig, serverConfig, supportReaderConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { prismaMock } from '../setup/jestSetup'
import {
    createAuthToken,
    createMockUser,
    withBearerAuth
} from '../setup/testSetup'

const url = `/api/${serverConfig.apiVersion}/chat/claude/guardrail-stats`
const secret = 'a-support-reader-secret-20-chars'
const stats = {
    since: '2026-12-18',
    user_text: { passed: 9, failed: 1 },
    reply: { passed: 8, failed: 1 },
    fallback_reply: { passed: 0, failed: 0 },
    rules: [{ check_type: 'reply', rule: 'diagnosis', count: 1 }],
    passed_reply_suspicion: [{ score: 2, count: 1 }]
}

const fetchMock = jest.fn()

const read = (query = '', credential = secret) =>
    supertest(App)
        .get(`${url}${query}`)
        .set('Authorization', `Bearer ${credential}`)

describe(`GET ${url}`, () => {
    const originalSecret = supportReaderConfig.secret

    beforeEach(() => {
        supportReaderConfig.secret = secret
        chatConfig.url = 'http://chat:8080'
        chatConfig.apiVersion = 'v1'
        chatConfig.internalApiKey = 'test-key'
        fetchMock.mockReset()
        fetchMock.mockResolvedValue(new Response(JSON.stringify(stats)))
        global.fetch = fetchMock
    })

    afterAll(() => {
        supportReaderConfig.secret = originalSecret
    })

    it('returns the counts and sends no user id to the chat service', async () => {
        const response = await read('?days=30')
        const [calledUrl, init] = fetchMock.mock.calls[0]

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toEqual(stats)
        expect(String(calledUrl))
            .toBe('http://chat:8080/api/v1/chat/guardrail-stats?days=30')
        expect(init.headers).not.toHaveProperty('X-User-ID')
    })

    it('defaults to the last 7 days', async () => {
        await read()

        expect(String(fetchMock.mock.calls[0][0])).toContain('days=7')
    })

    it.each(['?days=0', '?days=366', '?days=abc'])(
        'rejects %s without calling the chat service',
        async query => {
            const response = await read(query)

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(fetchMock).not.toHaveBeenCalled()
        }
    )

    it('returns 401 for a wrong secret', async () => {
        const response = await read('', 'wrong-secret-of-20-chars')

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('returns 401 to everyone while the secret is unset', async () => {
        supportReaderConfig.secret = ''

        expect((await read()).status).toBe(HttpStatusCodes.UNAUTHORIZED)
    })

    it('does not accept an admin session', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'ADMIN' } as never)

        const response = await withBearerAuth(
            supertest(App).get(url),
            createAuthToken(createMockUser({ role: 'ADMIN' }))
        )

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
    })
})
