import type { Request, Response } from 'express'

import { referralCookieName } from '../../constants/referral'
import { trackReferral } from '../../lib/referralTracking'
import * as referralService from '../../services/referralService'
import {
    createMockRequest,
    createMockResponse
} from '../setup/testSetup'

jest.mock('../../services/referralService', () => ({
    recordReferral: jest.fn()
}))

const userId = 'user-1'

const run = (cookies?: Record<string, string>) => {
    const req = createMockRequest({ cookies }) as Request
    const res = createMockResponse() as unknown as Response

    return { res, done: trackReferral(req, res, userId) }
}

describe('trackReferral', () => {
    beforeEach(() => {
        jest.clearAllMocks()
    })

    it.each([
        ['no cookies', undefined],
        ['no referral cookie', { other: 'x' }],
        ['a malformed referral cookie', { [referralCookieName]: 'A B@c' }]
    ])('does nothing for %s', async (_name, cookies) => {
        const { res, done } = run(cookies)
        await done

        expect(referralService.recordReferral).not.toHaveBeenCalled()
        expect(res.clearCookie).not.toHaveBeenCalled()
    })

    it('records the source for the user and clears the cookie', async () => {
        const { res, done } = run({ [referralCookieName]: 'reddit-post1' })
        await done

        expect(referralService.recordReferral)
            .toHaveBeenCalledWith(userId, 'reddit-post1')
        expect(res.clearCookie).toHaveBeenCalledWith(referralCookieName)
    })

    it('swallows a recording failure so auth still succeeds', async () => {
        ;(referralService.recordReferral as jest.Mock)
            .mockRejectedValueOnce(new Error('db down'))

        const { res, done } = run({ [referralCookieName]: 'reddit-post1' })

        await expect(done).resolves.toBeUndefined()
        expect(res.clearCookie).not.toHaveBeenCalled()
    })
})
