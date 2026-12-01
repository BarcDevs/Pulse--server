import { dayInMs } from './time'

export const referralCookieName = 'referral_source'

export const referralCookieMaxAgeMs = 90 * dayInMs

// Used for `ref`, `utm_source` and `utm_campaign`: a short label chosen by
// the owner for a shared link, e.g. `reddit-post1`
export const referralLabelPattern = /^[a-z0-9_.-]{1,60}$/
