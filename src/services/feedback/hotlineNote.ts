import { getMessages } from '../../locales'

const ISRAEL_TIMEZONES = new Set([
    'Asia/Jerusalem',
    'Asia/Tel_Aviv',
    'Israel'
])

// A missing timezone means Israel: Pulse is an Israeli product and the
// profile default is Asia/Jerusalem (same rule as the chat hotlines)
const isIsraelTimezone = (timezone: string | null): boolean =>
    timezone === null || ISRAEL_TIMEZONES.has(timezone)

// The numbers are fixed text from the locale files, never written by the
// model, so a digit can not be changed or invented. An empty message stays
// empty: it marks a silent intervention that shows nothing
export const appendHotlineNote = (
    message: string,
    userLanguage: string,
    timezone: string | null
): string => {
    if (!message)
        return message

    const { hotline } = getMessages(userLanguage).insights
    const note = isIsraelTimezone(timezone)
        ? hotline.israel
        : hotline.abroad

    return `${message}\n\n${note}`
}
