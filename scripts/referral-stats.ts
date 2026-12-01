/**
 * TODO: temporary. Delete this script and its `referral:stats` entry in
 * package.json once the admin app exists and reads GET /referral/stats.
 *
 * Prints how many users came from each referral source (ref, utm_source,
 * utm_campaign), with guests, registered and verified counts. Runs the same
 * query as the endpoint (referralModel.getStats) against the database the
 * environment points at (DEV_DATABASE_URL locally, DATABASE_URL elsewhere).
 *
 * Usage: npm run referral:stats -- [--from=2026-12-01] [--to=2026-12-31]
 */
import 'dotenv/config'

import { getReferralStats } from '../src/services/referralService'
import Prisma from '../src/utils/prismaClient'

const readDate = (name: string): Date | undefined => {
    const arg = process.argv.find((value) => value.startsWith(`--${name}=`))

    if (!arg) return undefined

    const date = new Date(arg.slice(name.length + 3))

    if (Number.isNaN(date.getTime())) {
        throw new Error(`--${name} is not a valid date`)
    }

    return date
}

const run = async () => {
    const rows = await getReferralStats(readDate('from'), readDate('to'))

    if (!rows.length) {
        console.info('No referrals in this range.')
        return
    }

    const columns = Object.keys(rows[0])
    const cell = (value: unknown) => String(value ?? '-')
    const widths = columns.map((column) => Math.max(
        column.length,
        ...rows.map((row) => cell(row[column as keyof typeof row]).length)
    ))
    const line = (values: string[]) => values
        .map((value, index) => value.padEnd(widths[index]))
        .join('  ')

    console.info(line(columns))
    rows.forEach((row) => console.info(
        line(columns.map((column) => cell(row[column as keyof typeof row])))
    ))
}

run()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(() => Prisma.$disconnect())
