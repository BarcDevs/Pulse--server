/**
 * TODO: temporary, with the artifact stopgap. Delete when the admin app reads
 * the funnel endpoint.
 *
 * Read-only. Prints the referral funnel as JSON (no emails, no names) for the
 * database the environment points at. Local: npm run referral:funnel
 * Production, on the server box over SSM:
 *   docker exec pulse-app node src/cli/referralFunnel.js [--from=...] [--to=...]
 */
import 'dotenv/config'

import { readDateFlag } from '../lib/referralStatsReport'
import { getReferralFunnel } from '../services/referralService'
import Prisma from '../utils/prismaClient'

const run = async () => {
    const args = process.argv.slice(2)
    const funnel = await getReferralFunnel(
        readDateFlag(args, 'from'),
        readDateFlag(args, 'to')
    )
    console.info(JSON.stringify({ generatedAt: new Date().toISOString(), sources: funnel }))
}

run()
    .catch((error: unknown) => {
        console.error(error instanceof Error ? error.message : error)
        process.exitCode = 1
    })
    .finally(() => Prisma.$disconnect())
