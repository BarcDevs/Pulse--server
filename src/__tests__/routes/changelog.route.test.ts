import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { prismaMock } from '../setup/jestSetup'
import {
    createAuthenticatedRequest,
    createAuthToken,
    createMockUser,
    withBearerAuth,
    withCsrfAuth
} from '../setup/testSetup'

const baseUrl = `/api/${serverConfig.apiVersion}/changelog`
const unseenUrl = `${baseUrl}/unseen`
const seenUrl = `${baseUrl}/seen`

const user = createMockUser()
const createdAt = new Date('2026-12-01T00:00:00Z')

const mockSeenState = (lastSeenChangelogKey: number | null) =>
    prismaMock.user.findUnique.mockResolvedValue({
        ...user,
        createdAt,
        lastSeenChangelogKey
    } as never)

describe(`GET ${unseenUrl}`, () => {
    it('returns 401 without a session', async () => {
        const response = await supertest(App)
            .get(unseenUrl)
            .query({ clientVersion: '1.47.0' })

        expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
    })

    it.each(['', '1.47', '1.47.0-beta', '1000.0.0'])(
        'returns 400 for clientVersion %p',
        async (clientVersion) => {
            mockSeenState(null)

            const response = await withBearerAuth(
                supertest(App)
                    .get(unseenUrl)
                    .query({ clientVersion }),
                createAuthToken(user)
            )

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.changelogEntry.findMany).not.toHaveBeenCalled()
        }
    )

    it('returns entries between the last seen and the client version', async () => {
        mockSeenState(1046000)
        const publishedAt = new Date('2026-12-10T00:00:00Z')
        prismaMock.changelogEntry.findMany.mockResolvedValue([{
            version: '1.47.0',
            sortKey: 1047000,
            itemsHe: ['חדש'],
            itemsEn: ['New'],
            publishedAt
        }])

        const response = await withBearerAuth(
            supertest(App)
                .get(unseenUrl)
                .query({ clientVersion: '1.47.0' }),
            createAuthToken(user)
        )

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toEqual([{
            version: '1.47.0',
            publishedAt: publishedAt.toISOString(),
            items: [{
                he: 'חדש',
                en: 'New'
            }]
        }])
        expect(prismaMock.changelogEntry.findMany).toHaveBeenCalledWith({
            where: {
                sortKey: {
                    gt: 1046000,
                    lte: 1047000
                },
                publishedAt: { gt: createdAt }
            },
            orderBy: { sortKey: 'desc' },
            take: 5
        })
    })

    it('starts from the beginning for a user who closed nothing yet', async () => {
        mockSeenState(null)
        prismaMock.changelogEntry.findMany.mockResolvedValue([])

        const response = await withBearerAuth(
            supertest(App)
                .get(unseenUrl)
                .query({ clientVersion: '1.47.0' }),
            createAuthToken(user)
        )

        expect(response.status).toBe(HttpStatusCodes.OK)
        expect(response.body.data).toEqual([])
        expect(prismaMock.changelogEntry.findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    sortKey: {
                        gt: -1,
                        lte: 1047000
                    }
                })
            })
        )
    })
})

describe(`POST ${seenUrl}`, () => {
    const post = (body: object) => {
        const {
            token,
            csrfSecret,
            csrfToken
        } = createAuthenticatedRequest(user)

        return withCsrfAuth(
            supertest(App)
                .post(seenUrl)
                .send(body),
            token,
            csrfSecret,
            csrfToken
        )
    }

    it('moves the last seen key forward only', async () => {
        mockSeenState(null)

        const response = await post({ version: '1.47.0' })

        expect(response.status).toBe(HttpStatusCodes.NO_CONTENT)
        expect(prismaMock.user.updateMany).toHaveBeenCalledWith({
            where: {
                id: user.id,
                OR: [
                    { lastSeenChangelogKey: null },
                    { lastSeenChangelogKey: { lt: 1047000 } }
                ]
            },
            data: { lastSeenChangelogKey: 1047000 }
        })
    })

    it('returns 400 for an invalid version', async () => {
        mockSeenState(null)

        const response = await post({ version: 'latest' })

        expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
        expect(prismaMock.user.updateMany).not.toHaveBeenCalled()
    })
})
