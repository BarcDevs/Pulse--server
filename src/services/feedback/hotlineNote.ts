import { getMessages } from '../../locales'

const ISRAEL_TIMEZONES = new Set([
    'Asia/Jerusalem',
    'Asia/Tel_Aviv',
    'Israel'
])

// At this mood or below the emotional line alone is offered, without the
// medical and police numbers, which belong to high severity
const VERY_LOW_MOOD = 2

// A missing timezone means Israel: Pulse is an Israeli product and the
// profile default is Asia/Jerusalem (same rule as the chat hotlines)
const isIsraelTimezone = (timezone: string | null): boolean =>
    timezone === null || ISRAEL_TIMEZONES.has(timezone)

// The numbers are fixed text from the locale files, never written by the
// model, so a digit can not be changed or invented. An empty message stays
// empty: it marks a silent intervention that shows nothing
type HotlineContext = {
    severity: string
    moodScore: number
    userLanguage: string
    timezone: string | null
}

export const appendHotlineNote = (
    message: string,
    {
        severity,
        moodScore,
        userLanguage,
        timezone
    }: HotlineContext
): string => {
    const isHigh = severity === 'high'

    if (!message || (!isHigh && moodScore > VERY_LOW_MOOD))
        return message

    const { hotline, emotionalLine } = getMessages(userLanguage).insights
    const notes = isHigh ? hotline : emotionalLine
    const note = isIsraelTimezone(timezone)
        ? notes.israel
        : notes.abroad

    return `${message}\n\n${note}`
}
