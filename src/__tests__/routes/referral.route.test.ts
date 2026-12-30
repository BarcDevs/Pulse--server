import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { referralCookieName } from '../../constants/referral'
import { prismaMock } from '../setup/jestSetup'
import {
    createAuthToken,
    createMockUser,
    withBearerAuth
} from '../setup/testSetup'

const baseUrl = `/api/${serverConfig.apiVersion}/referral`
const statsUrl = `${baseUrl}/stats`
const funnelUrl = `${baseUrl}/funnel`

const readCookie = (response: supertest.Response) => {
    const raw = response.headers['set-cookie'][0]
    const value = raw.slice(
        referralCookieName.length + 1,
        raw.indexOf(';')
    )

    return {
        raw,
        value: JSON.parse(decodeURIComponent(value))
    }
}

describe(`POST ${baseUrl}`, () => {
    it('stores every given value in an httpOnly cookie and returns 204', async () => {
        const response = await supertest(App)
            .post(baseUrl)
            .send({
                source: 'reddit-post1',
                utmSource: 'reddit',
                utmCampaign: 'launch'
            })

        const {
            raw,
            value
        } = readCookie(response)
        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(raw).toContain('HttpOnly')
        expect(value).toEqual({
            source: 'reddit-post1',
            utmSource: 'reddit',
            utmCampaign: 'launch'
        })
    })

    it('accepts utm params without a ref and lowercases them', async () => {
        const response = await supertest(App)
            .post(baseUrl)
            .send({ utmSource: ' Launch ' })

        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(readCookie(response).value).toEqual({ utmSource: 'launch' })
    })

    it.each([
        ['nothing', {}],
        ['an empty value', { source: '' }],
        ['a too long value', { utmCampaign: 'a'.repeat(61) }],
        ['a value that is not a label', { source: 'a b@c.com' }]
    ])('returns 400 for %s', async (_name, body) => {
        const response = await supertest(App)
            .post(baseUrl)
            .send(body)

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        expect(response.headers['set-cookie']).toBeUndefined()
    })
})

describe(`GET ${statsUrl}`, () => {
    const asAdmin = (request: supertest.Test) => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'ADMIN' } as never)

        return withBearerAuth(
            request,
            createAuthToken(createMockUser({ role: 'ADMIN' }))
        )
    }

    it('returns 401 without a session', async () => {
        const response = await supertest(App).get(statsUrl)

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })

    it('returns 403 for a signed-in non-admin', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'USER' } as never)

        const response = await withBearerAuth(
            supertest(App).get(statsUrl),
            createAuthToken(createMockUser())
        )

        expect(response.status).toBe(HttpStatusCodes.FORBIDDEN)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })

    it('returns the rows for an admin', async () => {
        const rows = [{
            source: 'reddit-post1',
            utmSource: null,
            utmCampaign: null,
            total: 3,
            guests: 1,
            registered: 2,
            verified: 1,
            deleted: 0
        }]
        prismaMock.$queryRaw.mockResolvedValue(rows as never)

        const response = await asAdmin(
            supertest(App).get(`${statsUrl}?from=2026-11-01&to=2026-11-30`)
        )

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toEqual(rows)
    })

    it.each([
        ['an invalid date', '?from=not-a-date'],
        ['from after to', '?from=2026-12-01&to=2026-11-01']
    ])('returns 400 for %s', async (_name, query) => {
        const response = await asAdmin(
            supertest(App).get(`${statsUrl}${query}`)
        )

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })
})

describe(`GET ${funnelUrl}`, () => {
    it('returns 401 without a session', async () => {
        const response = await supertest(App).get(funnelUrl)

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })

    it('returns 403 for a signed-in non-admin', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'USER' } as never)

        const response = await withBearerAuth(
            supertest(App).get(funnelUrl),
            createAuthToken(createMockUser())
        )

        expect(response.status).toBe(HttpStatusCodes.FORBIDDEN)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })

    it('returns the funnel per source for an admin, without test sources', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'ADMIN' } as never)
        prismaMock.$queryRaw
            .mockResolvedValueOnce([{
                id: 'abcdef12-3456-7890-abcd-ef1234567890',
                source: 'reddit-post1',
                createdAt: new Date('2026-12-01T10:00:00Z'),
                registeredAt: null,
                saveDialogAt: null,
                dashboardAt: null,
                isGuest: true,
                hasGoogle: false,
                emailVerified: false,
                checkInDates: []
            }, {
                id: '99999999-3456-7890-abcd-ef1234567890',
                source: 'my-test',
                createdAt: new Date('2026-12-01T10:00:00Z'),
                registeredAt: null,
                saveDialogAt: null,
                dashboardAt: null,
                isGuest: true,
                hasGoogle: false,
                emailVerified: false,
                checkInDates: []
            }] as never)
            .mockResolvedValueOnce([
                { source: 'reddit-post1', visits: 4 }
            ] as never)

        const response = await withBearerAuth(
            supertest(App).get(funnelUrl),
            createAuthToken(createMockUser({ role: 'ADMIN' }))
        )

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toHaveLength(1)
        expect(response.body.data[0]).toMatchObject({
            source: 'reddit-post1',
            visits: 4,
            guests: 1
        })
    })

    it('returns 400 for an invalid date', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'ADMIN' } as never)

        const response = await withBearerAuth(
            supertest(App).get(`${funnelUrl}?from=not-a-date`),
            createAuthToken(createMockUser({ role: 'ADMIN' }))
        )

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })
})

describe(`POST ${baseUrl}/events, /start steps`, () => {
    const send = (type: string) => withBearerAuth(
        supertest(App).post(`${baseUrl}/events`).send({ type }),
        createAuthToken(createMockUser())
    )

    it.each([
        'formShown',
        'sliderMoved',
        'submitted',
        'submitFailed'
    ])('stores %s without the user id', async (type) => {
        prismaMock.userReferral.findUnique.mockResolvedValue(null)
        prismaMock.startFunnelEvent.create.mockResolvedValue({} as never)

        const response = await send(type)

        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(prismaMock.startFunnelEvent.create).toHaveBeenCalledWith({
            data: {
                type,
                source: null
            }
        })
        expect(prismaMock.userReferral.updateMany).not.toHaveBeenCalled()
    })

    it('keeps the link label of a referred visitor', async () => {
        prismaMock.userReferral.findUnique
            .mockResolvedValue({ source: 'fb1' } as never)
        prismaMock.startFunnelEvent.create.mockResolvedValue({} as never)

        await send('formShown')

        expect(prismaMock.startFunnelEvent.create).toHaveBeenCalledWith({
            data: {
                type: 'formShown',
                source: 'fb1'
            }
        })
    })

    it('returns 401 without a session', async () => {
        const response = await supertest(App)
            .post(`${baseUrl}/events`)
            .send({ type: 'formShown' })

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        expect(prismaMock.startFunnelEvent.create).not.toHaveBeenCalled()
    })
})

describe(`GET ${baseUrl}/start-funnel`, () => {
    it('returns 403 for a signed-in non-admin', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'USER' } as never)

        const response = await withBearerAuth(
            supertest(App).get(`${baseUrl}/start-funnel`),
            createAuthToken(createMockUser())
        )

        expect(response.status).toBe(HttpStatusCodes.FORBIDDEN)
        expect(prismaMock.$queryRaw).not.toHaveBeenCalled()
    })

    it('returns the totals for an admin', async () => {
        prismaMock.user.findUnique
            .mockResolvedValue({ role: 'ADMIN' } as never)
        prismaMock.$queryRaw.mockResolvedValue([
            { type: 'formShown', source: null, total: 5 }
        ] as never)

        const response = await withBearerAuth(
            supertest(App).get(`${baseUrl}/start-funnel`),
            createAuthToken(createMockUser({ role: 'ADMIN' }))
        )

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toEqual({
            formShown: 5,
            sliderMoved: 0,
            submitted: 0,
            submitFailed: 0
        })
    })
})
