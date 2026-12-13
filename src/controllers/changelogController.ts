import type { Request, Response } from 'express'

import { HttpStatusCodes } from '../constants/httpStatusCodes'
import { successResponse } from '../responses/success'
import type {
    MarkChangelogSeenType,
    UnseenChangelogQueryType
} from '../schemas/changelog/changelogQuerySchemas'
import {
    markChangelogSeenSchema,
    unseenChangelogQuerySchema
} from '../schemas/changelog/changelogQuerySchemas'
import * as changelogService from '../services/changelogService'
import {
    extractUserId,
    validateAndExtract
} from '../utils/controllerHelpers'

export const getUnseenChangelog = async (
    req: Request,
    res: Response
) => {
    const { clientVersion } = validateAndExtract<UnseenChangelogQueryType>(
        unseenChangelogQuerySchema,
        req.query
    )

    successResponse(
        res,
        await changelogService.getUnseen(
            extractUserId(req),
            clientVersion
        ),
        'Unseen changelog fetched'
    )
}

export const markChangelogSeen = async (
    req: Request,
    res: Response
) => {
    const { version } = validateAndExtract<MarkChangelogSeenType>(
        markChangelogSeenSchema,
        req.body
    )

    await changelogService.markSeen(
        extractUserId(req),
        version
    )

    res.status(HttpStatusCodes.NO_CONTENT).end()
}
