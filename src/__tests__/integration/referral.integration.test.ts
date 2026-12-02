import { deleteStaleGuests } from '../../models/authModel'
import {
    getReferralStats,
    recordReferral
} from '../../services/referralService'
import Prisma from '../../utils/prismaClient'

const makeUser = (
    name: string,
    isGuest: boolean
) => Prisma.user.create({
    data: {
        firstName: 'Referral',
        lastName: 'Tester',
        username: name,
        email: `${name}@test.com`,
        password: 'x',
        isGuest
    }
})

describe('Referral rows — Integration', () => {
    it('keeps the row, without a user, when the stale guest purge deletes the guest', async () => {
        const guest = await makeUser('stale-guest', true)
        await recordReferral(guest.id, { source: 'reddit-post1' })

        const deleted = await deleteStaleGuests(
            new Date(Date.now() + 60_000),
            10
        )

        expect(deleted).toBe(1)
        const rows = await Prisma.userReferral.findMany()
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
            source: 'reddit-post1',
            userId: null
        })
    })

    it('keeps the row when an account is deleted', async () => {
        const user = await makeUser('gone-user', false)
        await recordReferral(user.id, {
            source: 'reddit-post1',
            utmSource: 'reddit'
        })

        await Prisma.user.delete({ where: { id: user.id } })

        const rows = await Prisma.userReferral.findMany()
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
            utmSource: 'reddit',
            userId: null
        })
    })

    it('keeps the first referral of a user', async () => {
        const user = await makeUser('first-touch', true)

        await recordReferral(user.id, { source: 'first' })
        await recordReferral(user.id, { source: 'second' })

        const rows = await Prisma.userReferral.findMany()
        expect(rows).toHaveLength(1)
        expect(rows[0].source).toBe('first')
    })

    it('counts a row whose user is gone as deleted in the stats', async () => {
        const guest = await makeUser('live-guest', true)
        const registered = await makeUser('live-registered', false)
        const gone = await makeUser('gone-guest', true)
        await recordReferral(guest.id, { source: 'reddit-post1' })
        await recordReferral(registered.id, { source: 'reddit-post1' })
        await recordReferral(gone.id, { source: 'reddit-post1' })
        await Prisma.user.delete({ where: { id: gone.id } })

        const stats = await getReferralStats()

        expect(stats).toEqual([{
            source: 'reddit-post1',
            utmSource: null,
            utmCampaign: null,
            total: 3,
            guests: 1,
            registered: 1,
            verified: 0,
            deleted: 1
        }])
    })
})
