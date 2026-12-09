import type { Request, Response } from 'express'

import { HttpStatusCodes } from '../constants/httpStatusCodes'
import { getAiModels } from '../services/aiModelService'

export const getAiModel = async (
    req: Request,
    res: Response
) => {
    const models = await getAiModels(
        req.requestId ?? crypto.randomUUID()
    )

    res.status(HttpStatusCodes.OK).json(models)
}
