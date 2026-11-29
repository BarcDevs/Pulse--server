import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { referralCookieName } from '../../constants/referral'

const baseUrl = `/api/${serverConfig.apiVersion}/referral`

describe(`POST ${baseUrl}`, () => {
    it('sets the referral cookie and returns 204', async () => {
        const response = await supertest(App)
            .post(baseUrl)
            .send({ source: 'reddit-post1' })

        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(response.headers['set-cookie'][0])
            .toMatch(new RegExp(`^${referralCookieName}=reddit-post1;.*HttpOnly`))
    })

    it('lowercases the source', async () => {
        const response = await supertest(App)
            .post(baseUrl)
            .send({ source: ' Reddit-Post1 ' })

        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(response.headers['set-cookie'][0])
            .toContain(`${referralCookieName}=reddit-post1;`)
    })

    it.each([
        ['missing', {}],
        ['empty', { source: '' }],
        ['too long', { source: 'a'.repeat(41) }],
        ['not a label', { source: 'a b@c.com' }]
    ])('returns 400 for a %s source', async (_name, body) => {
        const response = await supertest(App)
            .post(baseUrl)
            .send(body)

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        expect(response.headers['set-cookie']).toBeUndefined()
    })
})
