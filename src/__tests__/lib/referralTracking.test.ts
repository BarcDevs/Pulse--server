import type { Request, Response } from 'express'

import { referralCookieName } from '../../constants/referral'
import { trackReferral } from '../../lib/referralTracking'
import * as referralService from '../../services/referralService'
import {
    createMockRequest,
    createMockResponse
} from '../setup/testSetup'

jest.mock('../../services/referralService', () => ({
    recordReferral: jest.fn(),
    markRegistered: jest.fn()
}))

const userId = 'user-1'

const cookieOf = (value: unknown) => ({
    [referralCookieName]: JSON.stringify(value)
})

const run = (
    cookies?: Record<string, string>,
    isRegistration = false
) => {
    const req = createMockRequest({ cookies }) as Request
    const res = createMockResponse() as unknown as Response

    return {
        res,
        done: trackReferral(req, res, userId, isRegistration)
    }
}

describe('trackReferral', () => {
    beforeEach(() => {
        jest.clearAllMocks()
    })

    it.each([
        ['no cookies', undefined],
        ['no referral cookie', { other: 'x' }],
        ['a cookie that is not JSON', { [referralCookieName]: 'reddit' }],
        ['a malformed value', cookieOf({ source: 'A B@c' })],
        ['an empty referral', cookieOf({})]
    ])('does nothing for %s', async (_name, cookies) => {
        const {
            res,
            done
        } = run(cookies)
        await done

        expect(referralService.recordReferral).not.toHaveBeenCalled()
        expect(res.clearCookie).not.toHaveBeenCalled()
    })

    it('records the referral for the user and clears the cookie', async () => {
        const referral = {
            source: 'reddit-post1',
            utmSource: 'reddit',
            utmCampaign: 'launch'
        }
        const {
            res,
            done
        } = run(cookieOf(referral))
        await done

        expect(referralService.recordReferral)
            .toHaveBeenCalledWith(userId, referral)
        expect(res.clearCookie).toHaveBeenCalledWith(referralCookieName)
    })

    it('records a link that carried only utm params', async () => {
        const { done } = run(cookieOf({ utmSource: 'launch' }))
        await done

        expect(referralService.recordReferral)
            .toHaveBeenCalledWith(userId, { utmSource: 'launch' })
    })

    it('does not mark a registration for a guest', async () => {
        const { done } = run(cookieOf({ source: 'reddit-post1' }))
        await done

        expect(referralService.markRegistered).not.toHaveBeenCalled()
    })

    it('marks a registration even when the cookie is already gone', async () => {
        const { done } = run(undefined, true)
        await done

        expect(referralService.recordReferral).not.toHaveBeenCalled()
        expect(referralService.markRegistered)
            .toHaveBeenCalledWith(userId)
    })

    it('swallows a recording failure so auth still succeeds', async () => {
        ;(referralService.recordReferral as jest.Mock)
            .mockRejectedValueOnce(new Error('db down'))

        const {
            res,
            done
        } = run(cookieOf({ source: 'reddit-post1' }))

        await expect(done).resolves.toBeUndefined()
        expect(res.clearCookie).not.toHaveBeenCalled()
    })
})
