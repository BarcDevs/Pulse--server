import type { ReferralData } from '../models/referralModel'
import * as referralModel from '../models/referralModel'

export const recordReferral = (
    userId: string,
    data: ReferralData
) => referralModel.createIfAbsent(userId, data)

// No range means everything up to now
export const getReferralStats = (
    from: Date = new Date(0),
    to: Date = new Date()
) => referralModel.getStats(from, to)
