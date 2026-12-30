import { dayInMs } from './time'

export const referralCookieName = 'referral_source'

export const referralCookieMaxAgeMs = 90 * dayInMs

// Used for `ref`, `utm_source` and `utm_campaign`: a short label chosen by
// the owner for a shared link, e.g. `reddit-post1`
export const referralLabelPattern = /^[a-z0-9_.-]{1,60}$/

// The funnel steps a logged-in client reports itself. `registered` is set by
// the server on signup or upgrade, so it is not reportable.
export const referralFunnelEvents = {
    saveDialog: 'saveDialogAt',
    dashboard: 'dashboardAt'
} as const

// Anonymous steps of the guest page `/start`, counted for every visit whether
// or not the visitor came through a referral link
export const startFunnelEvents = [
    'formShown',
    'sliderMoved',
    'submitted',
    'submitFailed'
] as const

export type StartFunnelEventType = (typeof startFunnelEvents)[number]
