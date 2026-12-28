import { monthInMs } from '../time'

export const supportTicketListDefaultLimit = 20

export const supportTicketExcerptMaxLength = 120

export const supportReaderSecretMinLength = 16

export const supportReaderRateLimitKey = 'support-reader'

export const supportTicketClosedRetentionMs = 6 * monthInMs

export const supportTicketOpenRetentionMs = 24 * monthInMs

export const supportReplyEmailSubjectPrefix = 'Re: [Pulse support]'

export const redactedEmailPlaceholder = '[email]'

export const redactedNumberPlaceholder = '[number]'

export const redactedLinkPlaceholder = '[link]'

export const redactedTokenPlaceholder = '[token]'

// a JWT, or 32 or more base64, base64url or hex characters: session tokens, API keys and reset codes
export const tokenRedactionPattern = /[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}|[A-Za-z0-9+/_-]{32,}={0,2}/g

// a link with any scheme, a www. link, or a bare domain or IPv4 (optional port) followed by a path, query or fragment;
// not preceded by a letter, digit or @, so an email is left to the email rule; a backslash counts as a slash
export const linkRedactionPattern = /(?:[a-z][a-z0-9+.-]*:[/\\]{2}|www\.|(?<![\p{L}\p{N}@])(?:(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?(?=[/?#\\]))\S+/giu

export const emailRedactionPattern = /[^\s@]+@[^\s@]+\.[^\s@]+/g

// 9 or more digits, allowing up to 3 separators (space . - parentheses) between digits: phones and long ids
export const numberRedactionPattern = /\+?\(?\d(?:[\s().-]{0,3}\d){8,}/g

// authority (may still hold credentials) and first path segment of a link, dropping the rest of the path, query and fragment
export const linkShortenPattern = /^(?:[a-z][a-z0-9+.-]*:[/\\]{2})?([^/?#\\]*)(?:\/([^/?#\\]*))?/i

// a first path segment that reads as a page name (goals, reset-password), not a handle, token or id
export const linkPageNameSegmentPattern = /^[a-z]+(?:-[a-z]+)*$/

export const linkPageNameSegmentMaxLength = 30

export const linkTrailingPunctuationPattern = /[.,;:!?)\]'"]+$/
