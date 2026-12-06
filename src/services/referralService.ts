import { referralFunnelEvents } from '../constants/referral'
import type { ReferralData } from '../models/referralModel'
import * as referralModel from '../models/referralModel'

export const recordReferral = (
    userId: string,
    data: ReferralData
) => referralModel.createIfAbsent(userId, data)

export const recordVisit = (data: ReferralData) =>
    referralModel.createVisit(data)

export const markRegistered = (userId: string) =>
    referralModel.markStep(userId, 'registeredAt')

export const markStep = (
    userId: string,
    type: keyof typeof referralFunnelEvents
) => referralModel.markStep(
    userId,
    referralFunnelEvents[type]
)

// No range means everything up to now
export const getReferralStats = (
    from: Date = new Date(0),
    to: Date = new Date()
) => referralModel.getStats(from, to)
