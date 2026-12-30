import {
    referralFunnelEvents,
    startFunnelEvents,
    type StartFunnelEventType } from '../constants/referral'
import { buildFunnel, buildStartFunnel } from '../lib/referralFunnel'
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

const isStartEvent = (type: string): type is StartFunnelEventType =>
    (startFunnelEvents as readonly string[]).includes(type)

// The user id only finds the referral source (so test traffic can be left out).
// It is never stored with a `/start` event
const recordStartEvent = async (
    userId: string,
    type: StartFunnelEventType
) => referralModel.createStartEvent(
    type,
    await referralModel.findSource(userId)
)

export const markStep = (
    userId: string,
    type: keyof typeof referralFunnelEvents | StartFunnelEventType
) => isStartEvent(type)
    ? recordStartEvent(userId, type)
    : referralModel.markStep(
        userId,
        referralFunnelEvents[type]
    )

export const getStartFunnel = async (
    from: Date = new Date(0),
    to: Date = new Date()
) => buildStartFunnel(
    await referralModel.getStartEventCounts(from, to)
)

// No range means everything up to now
export const getReferralStats = (
    from: Date = new Date(0),
    to: Date = new Date()
) => referralModel.getStats(from, to)

export const getReferralFunnel = async (
    from: Date = new Date(0),
    to: Date = new Date()
) => {
    const [users, visits] = await Promise.all([
        referralModel.getFunnelUsers(from, to),
        referralModel.getVisitCounts(from, to)
    ])
    return buildFunnel(
        users.map(row => ({ ...row, checkInDates: row.checkInDates ?? [] })),
        visits
    )
}
