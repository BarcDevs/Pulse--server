import type { Request, Response } from 'express'

import { isDev } from '../../config'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import {
    referralCookieMaxAgeMs,
    referralCookieName
} from '../constants/referral'
import { isExcludedFromFunnel } from '../lib/funnelExclusion'
import { successResponse } from '../responses/success'
import type { CaptureReferralType } from '../schemas/referral/captureReferralSchema'
import { captureReferralSchema } from '../schemas/referral/captureReferralSchema'
import type { ReferralEventType } from '../schemas/referral/referralEventSchema'
import { referralEventSchema } from '../schemas/referral/referralEventSchema'
import type { ReferralStatsQueryType } from '../schemas/referral/referralStatsQuerySchema'
import { referralStatsQuerySchema } from '../schemas/referral/referralStatsQuerySchema'
import * as referralService from '../services/referralService'
import { validateAndExtract } from '../utils/controllerHelpers'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

export const captureReferral = (
    req: Request,
    res: Response
) => {
    const referral = validateAndExtract<CaptureReferralType>(
        captureReferralSchema,
        req.body
    )

    // Kept until a user is created, so a later visit or Google sign-in still counts
    res.cookie(referralCookieName, JSON.stringify(referral), {
        httpOnly: true,
        sameSite: 'lax',
        secure: !isDev,
        maxAge: referralCookieMaxAgeMs
    })

    // A visit is counted even when no user ever follows. A failure here must
    // not stop the cookie, which is what attributes the later user
    if (!isExcludedFromFunnel(req))
        referralService.recordVisit(referral).catch((error: unknown) => {
            logger.warn(
                'Referral visit not recorded',
                toLoggableError(error)
            )
        })

    res.status(HttpStatusCodes.NO_CONTENT).end()
}

export const recordReferralEvent = async (
    req: Request,
    res: Response
) => {
    const { type } = validateAndExtract<ReferralEventType>(
        referralEventSchema,
        req.body
    )

    if (!isExcludedFromFunnel(req))
        await referralService.markStep(
            req.userId as string,
            type
        )

    res.status(HttpStatusCodes.NO_CONTENT).end()
}

export const getReferralStats = async (
    req: Request,
    res: Response
) => {
    const {
        from,
        to
    } = validateAndExtract<ReferralStatsQueryType>(
        referralStatsQuerySchema,
        req.query
    )

    successResponse(
        res,
        await referralService.getReferralStats(from, to),
        'Referral stats fetched'
    )
}

export const getReferralFunnel = async (
    req: Request,
    res: Response
) => {
    const {
        from,
        to
    } = validateAndExtract<ReferralStatsQueryType>(
        referralStatsQuerySchema,
        req.query
    )

    successResponse(
        res,
        await referralService.getReferralFunnel(from, to),
        'Referral funnel fetched'
    )
}

export const getStartFunnel = async (
    req: Request,
    res: Response
) => {
    const {
        from,
        to
    } = validateAndExtract<ReferralStatsQueryType>(
        referralStatsQuerySchema,
        req.query
    )

    successResponse(
        res,
        await referralService.getStartFunnel(from, to),
        'Start page funnel fetched'
    )
}
