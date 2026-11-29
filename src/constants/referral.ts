import { dayInMs } from './time'

export const referralCookieName = 'referral_source'

export const referralCookieMaxAgeMs = 90 * dayInMs

// A label chosen by the owner for a shared link, e.g. `reddit-post1`
export const referralSourcePattern = /^[a-z0-9_-]{1,40}$/
