import type { ReferralStatsRow } from '../models/referralModel'

const DATE_FLAG_PREFIX = '--'

// `--from=2026-12-01` -> a Date; undefined when the flag is absent
export const readDateFlag = (
    args: string[],
    name: string
): Date | undefined => {
    const prefix = `${DATE_FLAG_PREFIX}${name}=`
    const arg = args.find((value) => value.startsWith(prefix))

    if (!arg) return undefined

    const date = new Date(arg.slice(prefix.length))

    if (Number.isNaN(date.getTime())) {
        throw new Error(`--${name} is not a valid date`)
    }

    return date
}

// A plain aligned table, one line per row; null becomes `-`
export const formatStatsTable = (rows: ReferralStatsRow[]): string[] => {
    const columns = Object.keys(rows[0]) as (keyof ReferralStatsRow)[]
    const cell = (value: unknown) => String(value ?? '-')
    const widths = columns.map((column) => Math.max(
        column.length,
        ...rows.map((row) => cell(row[column]).length)
    ))
    const line = (values: string[]) => values
        .map((value, index) => value.padEnd(widths[index]))
        .join('  ')
        .trimEnd()

    return [
        line(columns),
        ...rows.map((row) => line(columns.map((column) => cell(row[column]))))
    ]
}
