import { launchFunnelConfig } from '../../../config'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import * as launchFunnelService from '../../services/launchFunnelService'
import { prismaMock } from '../setup/jestSetup'

const token = 'tok_AAAAAAAAAAAAAAAAAAAA'
const answer = (issued: unknown, status: number = HttpStatusCodes.OK) => ({
    status,
    json: async () => ({ issued })
})

describe.each([
    ['recordGuest', launchFunnelService.recordGuest],
    ['recordRegistered', launchFunnelService.recordRegistered]
])('%s', (_name, record) => {
    const originalSecret = launchFunnelConfig.secret
    const originalFetch = global.fetch
    const fetchMock = jest.fn()

    beforeEach(() => {
        jest.clearAllMocks()
        launchFunnelConfig.secret = 'a-shared-secret-of-20-chars'
        global.fetch = fetchMock
    })

    afterAll(() => {
        launchFunnelConfig.secret = originalSecret
        global.fetch = originalFetch
    })

    it('stores a code the mailer issued', async () => {
        fetchMock.mockResolvedValue(answer(true))

        await record(token)

        expect(prismaMock.launchFunnelToken.upsert).toHaveBeenCalledTimes(1)
    })

    it('drops a code set by hand in the cookie', async () => {
        fetchMock.mockResolvedValue(answer(false))

        await record(token)

        expect(prismaMock.launchFunnelToken.upsert).not.toHaveBeenCalled()
    })

    it.each([
        ['a route that is not there', answer(undefined, HttpStatusCodes.NOT_FOUND)],
        ['a refused secret', answer(undefined, HttpStatusCodes.UNAUTHORIZED)],
        ['a body without the answer', answer(undefined)]
    ])('throws for %s', async (_case, response) => {
        fetchMock.mockResolvedValue(response)

        await expect(record(token)).rejects.toThrow()
        expect(prismaMock.launchFunnelToken.upsert).not.toHaveBeenCalled()
    })

    it('throws while the secret is unset, without calling the mailer', async () => {
        launchFunnelConfig.secret = ''

        await expect(record(token)).rejects.toThrow()
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it('throws when the mailer cannot answer, so the cookie is kept', async () => {
        fetchMock.mockRejectedValue(new Error('timeout'))

        await expect(record(token)).rejects.toThrow('timeout')
        expect(prismaMock.launchFunnelToken.upsert).not.toHaveBeenCalled()
    })
})
