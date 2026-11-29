import * as referralModel from '../models/referralModel'

export const recordReferral = (
    userId: string,
    source: string
) => referralModel.createIfAbsent(userId, source)
