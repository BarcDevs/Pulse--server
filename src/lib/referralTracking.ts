import type { Request, Response } from 'express'

import { referralCookieName } from '../constants/referral'
import { captureReferralSchema } from '../schemas/referral/captureReferralSchema'
import * as referralService from '../services/referralService'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

import { isExcludedFromFunnel } from './funnelExclusion'

// The cookie is client-controlled, so it is parsed and validated again
const readReferral = (cookie: unknown) => {
    if (typeof cookie !== 'string') return null

    try {
        const parsed = captureReferralSchema.safeParse(
            JSON.parse(cookie)
        )

        return parsed.success ? parsed.data : null
    } catch {
        return null
    }
}

// Ties the visitor's referral cookie to the user. Called when a user row is
// created (guest or signup) and on a guest upgrade, so a guest who never
// registers is still attributed. Never lets a referral failure break auth
export const trackReferral = async (
    req: Request,
    res: Response,
    userId: string,
    isRegistration = false
): Promise<void> => {
    const referral = readReferral(req.cookies?.[referralCookieName])

    try {
        if (referral && !isExcludedFromFunnel(req)) {
            await referralService.recordReferral(userId, referral)
            res.clearCookie(referralCookieName)
        }

        // After the cookie step: a guest who upgrades has no cookie left, but
        // the row from guest creation is there to mark
        if (isRegistration)
            await referralService.markRegistered(userId)
    } catch (error) {
        logger.warn(
            'Referral not recorded',
            toLoggableError(error)
        )
    }
}
