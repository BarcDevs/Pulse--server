import type { Request, Response } from 'express'

import { referralCookieName } from '../../constants/referral'
import {
    captureReferral,
    recordReferralEvent
} from '../../controllers/referralController'
import { isExcludedFromFunnel } from '../../lib/funnelExclusion'
import { trackReferral } from '../../lib/referralTracking'
import * as referralService from '../../services/referralService'
import {
    createMockRequest,
    createMockResponse
} from '../setup/testSetup'

jest.mock('../../lib/funnelExclusion', () => ({
    isExcludedFromFunnel: jest.fn()
}))

jest.mock('../../services/referralService', () => ({
    recordVisit: jest.fn().mockResolvedValue(undefined),
    recordReferral: jest.fn(),
    markRegistered: jest.fn(),
    markStep: jest.fn()
}))

const response = () => ({
    ...createMockResponse(),
    cookie: jest.fn(),
    end: jest.fn(),
    status: jest.fn().mockReturnThis()
}) as unknown as Response

describe('funnel counting for an excluded address', () => {
    beforeEach(() => {
        jest.clearAllMocks()
        jest.mocked(isExcludedFromFunnel).mockReturnValue(true)
    })

    it('does not count a link visit but still keeps the referral cookie', () => {
        const res = response()

        captureReferral(
            createMockRequest({ body: { source: 'reddit' } }) as Request,
            res
        )

        expect(referralService.recordVisit).not.toHaveBeenCalled()
        expect(res.cookie).toHaveBeenCalled()
    })

    it('does not record a funnel step', async () => {
        await recordReferralEvent(
            createMockRequest({
                body: { type: 'formShown' },
                userId: 'user-1'
            }) as Request,
            response()
        )

        expect(referralService.markStep).not.toHaveBeenCalled()
    })

    it('does not tie a referral to the new user', async () => {
        await trackReferral(
            createMockRequest({
                cookies: { [referralCookieName]: JSON.stringify({ source: 'reddit' }) }
            }) as Request,
            response(),
            'user-1'
        )

        expect(referralService.recordReferral).not.toHaveBeenCalled()
    })
})
