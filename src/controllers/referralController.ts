import type { Request, Response } from 'express'

import { isDev } from '../../config'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import {
    referralCookieMaxAgeMs,
    referralCookieName
} from '../constants/referral'
import { successResponse } from '../responses/success'
import type { CaptureReferralType } from '../schemas/referral/captureReferralSchema'
import { captureReferralSchema } from '../schemas/referral/captureReferralSchema'
import type { ReferralStatsQueryType } from '../schemas/referral/referralStatsQuerySchema'
import { referralStatsQuerySchema } from '../schemas/referral/referralStatsQuerySchema'
import * as referralService from '../services/referralService'
import { validateAndExtract } from '../utils/controllerHelpers'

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
