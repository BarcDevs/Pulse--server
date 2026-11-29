import type { Request, Response } from 'express'

import { isDev } from '../../config'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import {
    referralCookieMaxAgeMs,
    referralCookieName
} from '../constants/referral'
import type { CaptureReferralType } from '../schemas/referral/captureReferralSchema'
import { captureReferralSchema } from '../schemas/referral/captureReferralSchema'
import { validateAndExtract } from '../utils/controllerHelpers'

export const captureReferral = (
    req: Request,
    res: Response
) => {
    const { source } = validateAndExtract<CaptureReferralType>(
        captureReferralSchema,
        req.body
    )

    // Kept until a user is created, so a later visit or Google sign-in still counts
    res.cookie(referralCookieName, source, {
        httpOnly: true,
        sameSite: 'lax',
        secure: !isDev,
        maxAge: referralCookieMaxAgeMs
    })

    res.status(HttpStatusCodes.NO_CONTENT).end()
}
