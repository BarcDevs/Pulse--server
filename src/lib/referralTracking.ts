import type { Request, Response } from 'express'

import {
    referralCookieName,
    referralSourcePattern
} from '../constants/referral'
import * as referralService from '../services/referralService'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

// Ties the visitor's referral cookie to the user. Called when a user row is
// created (guest or signup) and on a guest upgrade, so a guest who never
// registers is still attributed. Never lets a referral failure break auth
export const trackReferral = async (
    req: Request,
    res: Response,
    userId: string
): Promise<void> => {
    const source: unknown = req.cookies?.[referralCookieName]

    if (
        typeof source !== 'string'
        || !referralSourcePattern.test(source)
    )
        return

    try {
        await referralService.recordReferral(userId, source)
        res.clearCookie(referralCookieName)
    } catch (error) {
        logger.warn(
            'Referral not recorded',
            toLoggableError(error)
        )
    }
}
