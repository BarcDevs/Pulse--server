// A client version, e.g. `1.47.0`. Each part stays under 1000 so it fits the sort key
export const changelogVersionPattern = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/

export const changelogLimits = {
    entriesPerPopup: 5,
    minItems: 1,
    maxItems: 6,
    maxItemChars: 120
} as const
