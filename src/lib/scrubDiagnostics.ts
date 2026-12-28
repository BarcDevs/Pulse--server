import type { Prisma as PrismaTypes } from '../../prisma/generated/prisma/client'
import {
    emailRedactionPattern,
    numberRedactionPattern,
    redactedEmailPlaceholder,
    redactedNumberPlaceholder,
    redactedTokenPlaceholder,
    tokenRedactionPattern
} from '../constants/support/supportTickets'

type JsonValue = PrismaTypes.JsonValue

const scrubString = (text: string): string =>
    text
        .replace(emailRedactionPattern, redactedEmailPlaceholder)
        .replace(tokenRedactionPattern, redactedTokenPlaceholder)
        .replace(numberRedactionPattern, redactedNumberPlaceholder)

// Diagnostics come from the user's browser, so every string in them is
// treated like free text: emails, tokens and long numbers are replaced
// before anything is stored or emailed
export const scrubDiagnostics = (value: JsonValue): JsonValue => {
    if (typeof value === 'string')
        return scrubString(value)

    if (Array.isArray(value))
        return value.map(scrubDiagnostics)

    if (value && typeof value === 'object')
        return Object.fromEntries(
            Object.entries(value).map(([key, entry]) => [
                scrubString(key),
                entry === undefined ? entry : scrubDiagnostics(entry)
            ])
        )

    return value
}
