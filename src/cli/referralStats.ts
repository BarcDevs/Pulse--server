/**
 * TODO: temporary. Delete this file, `src/lib/referralStatsReport.ts` and the
 * `referral:stats` entry in package.json once the admin app exists and reads
 * GET /referral/stats.
 *
 * Prints how many users came from each referral source (ref, utm_source,
 * utm_campaign), with guests, registered and verified counts. Same query as
 * the endpoint (referralModel.getStats), against the database the environment
 * points at. It lives in src/ so it is compiled into the production image.
 *
 * Local (Neon): npm run referral:stats -- [--from=2026-12-01] [--to=2026-12-31]
 * Production, on the server box over SSM (the container holds DATABASE_URL):
 *   docker exec pulse-app node src/cli/referralStats.js [--from=...] [--to=...]
 */
import 'dotenv/config'

import {
    formatStatsTable,
    readDateFlag
} from '../lib/referralStatsReport'
import { getReferralStats } from '../services/referralService'
import Prisma from '../utils/prismaClient'

const run = async () => {
    const args = process.argv.slice(2)
    const rows = await getReferralStats(
        readDateFlag(args, 'from'),
        readDateFlag(args, 'to')
    )

    if (!rows.length) {
        console.info('No referrals in this range.')
        return
    }

    formatStatsTable(rows).forEach((line) => console.info(line))
}

run()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(() => Prisma.$disconnect())
