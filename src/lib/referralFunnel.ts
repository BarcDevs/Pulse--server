// Pure funnel maths for the referral dashboard. No database, no PII: the rows
// it reads carry timestamps and flags only, never an email or a name.

import { startFunnelEvents,type StartFunnelEventType } from '../constants/referral'

const dayMs = 24 * 60 * 60 * 1000

// Sources whose name contains one of these are our own test traffic
const testSourcePattern = /test|check/i

export type FunnelUserRow = {
    id: string
    source: string | null
    createdAt: Date
    registeredAt: Date | null
    saveDialogAt: Date | null
    dashboardAt: Date | null
    isGuest: boolean | null
    hasGoogle: boolean | null
    emailVerified: boolean | null
    checkInDates: Date[]
}

export type FunnelVisitRow = {
    source: string | null
    visits: number
}

export type FunnelStep = 'visited' | 'guest' | 'checkedIn' | 'saveDialog' | 'signedUp' | 'dashboard'

export type FunnelReferral = {
    id: string
    createdAt: Date
    furthestStep: FunnelStep
    signupMethod: 'google' | 'email' | null
    emailVerified: boolean
    checkIns: number
    hoursToSignup: number | null
    returnedD1: boolean
    returnedD7: boolean
}

export type FunnelSource = {
    source: string
    visits: number
    guests: number
    checkedIn: number
    saveDialog: number
    signedUp: number
    dashboard: number
    // Guests who entered and never checked in
    noCheckIn: number
    returnedD1: number
    returnedD7: number
    signedUpGoogle: number
    signedUpEmail: number
    emailVerified: number
    medianHoursToSignup: number | null
    referrals: FunnelReferral[]
}

export type StartFunnelCountRow = {
    type: string
    source: string | null
    total: number
}

export type StartFunnelCounts = Record<StartFunnelEventType, number>

export const noSourceLabel = '(none)'

export const isTestSource = (source: string | null): boolean =>
    source !== null && testSourcePattern.test(source)

const sourceKey = (source: string | null) => source ?? noSourceLabel

const dayKey = (date: Date) => date.toISOString().slice(0, 10)

// A day-N return is a check-in made on the calendar day N days after entry (UTC)
const returnedOn = (row: FunnelUserRow, days: number) => {
    const target = dayKey(new Date(row.createdAt.getTime() + days * dayMs))
    return row.checkInDates.some(date => dayKey(date) === target)
}

const median = (values: number[]): number | null => {
    if (!values.length) return null
    const sorted = [...values].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

const toReferral = (row: FunnelUserRow): FunnelReferral => {
    const signedUp = row.registeredAt !== null || row.isGuest === false
    const checkedIn = row.checkInDates.length > 0
    const furthestStep: FunnelStep = row.dashboardAt
        ? 'dashboard'
        : signedUp
            ? 'signedUp'
            : row.saveDialogAt
                ? 'saveDialog'
                : checkedIn
                    ? 'checkedIn'
                    : 'guest'
    const hoursToSignup = row.registeredAt
        ? Math.round((row.registeredAt.getTime() - row.createdAt.getTime()) / 36e5 * 10) / 10
        : null
    return {
        // First 8 characters only: enough to tell rows apart, not an identity
        id: row.id.slice(0, 8),
        createdAt: row.createdAt,
        furthestStep,
        signupMethod: signedUp ? (row.hasGoogle ? 'google' : 'email') : null,
        emailVerified: row.emailVerified === true,
        checkIns: row.checkInDates.length,
        hoursToSignup,
        returnedD1: returnedOn(row, 1),
        returnedD7: returnedOn(row, 7)
    }
}

const emptySource = (source: string, visits: number): FunnelSource => ({
    source,
    visits,
    guests: 0,
    checkedIn: 0,
    saveDialog: 0,
    signedUp: 0,
    dashboard: 0,
    noCheckIn: 0,
    returnedD1: 0,
    returnedD7: 0,
    signedUpGoogle: 0,
    signedUpEmail: 0,
    emailVerified: 0,
    medianHoursToSignup: null,
    referrals: []
})

const stepOrder: FunnelStep[] = ['visited', 'guest', 'checkedIn', 'saveDialog', 'signedUp', 'dashboard']

// A step counts the user if they reached it OR any later one, so a user who
// skipped the dialog still counts as signed up, and the funnel never grows
const reached = (
    referral: FunnelReferral,
    row: FunnelUserRow,
    step: FunnelStep
) => {
    if (step === 'checkedIn') return referral.checkIns > 0 || stepOrder.indexOf(referral.furthestStep) >= 3
    if (step === 'saveDialog') return row.saveDialogAt !== null || stepOrder.indexOf(referral.furthestStep) >= 4
    return stepOrder.indexOf(referral.furthestStep) >= stepOrder.indexOf(step)
}

export const buildFunnel = (
    users: FunnelUserRow[],
    visits: FunnelVisitRow[]
): FunnelSource[] => {
    const sources = new Map<string, FunnelSource>()
    const signupHours = new Map<string, number[]>()

    visits
        .filter(visit => !isTestSource(visit.source))
        .forEach(visit => {
            const key = sourceKey(visit.source)
            const entry = sources.get(key) ?? emptySource(key, 0)
            entry.visits += visit.visits
            sources.set(key, entry)
        })

    users
        .filter(row => !isTestSource(row.source))
        .forEach(row => {
            const key = sourceKey(row.source)
            const entry = sources.get(key) ?? emptySource(key, 0)
            const referral = toReferral(row)
            entry.guests += 1
            if (reached(
                referral,
                row,
                'checkedIn'
            )) entry.checkedIn += 1
            else entry.noCheckIn += 1
            if (reached(
                referral,
                row,
                'saveDialog'
            )) entry.saveDialog += 1
            if (reached(
                referral,
                row,
                'signedUp'
            )) {
                entry.signedUp += 1
                if (referral.signupMethod === 'google') entry.signedUpGoogle += 1
                else entry.signedUpEmail += 1
                if (referral.emailVerified) entry.emailVerified += 1
                if (referral.hoursToSignup !== null) {
                    signupHours.set(key, [...(signupHours.get(key) ?? []), referral.hoursToSignup])
                }
            }
            if (reached(
                referral,
                row,
                'dashboard'
            )) entry.dashboard += 1
            if (referral.returnedD1) entry.returnedD1 += 1
            if (referral.returnedD7) entry.returnedD7 += 1
            entry.referrals.push(referral)
            sources.set(key, entry)
        })

    return [...sources.values()]
        .map(entry => ({
            ...entry,
            // The link visit count can lag the guest count (cookie reuse), never show a drop above 100%
            visits: Math.max(entry.visits, entry.guests),
            medianHoursToSignup: median(signupHours.get(entry.source) ?? [])
        }))
        .sort((a, b) => b.visits - a.visits || a.source.localeCompare(b.source))
}

// Totals per `/start` step, our own test traffic left out
export const buildStartFunnel = (
    rows: StartFunnelCountRow[]
): StartFunnelCounts => {
    const real = rows.filter(row => !isTestSource(row.source))

    return Object.fromEntries(
        startFunnelEvents.map(type => [
            type,
            real
                .filter(row => row.type === type)
                .reduce((sum, row) => sum + row.total, 0)
        ])
    ) as StartFunnelCounts
}
