import {
    getReferralStats,
    getStartFunnel,
    markRegistered,
    markStep,
    recordReferral,
    recordVisit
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

    it('counts /start steps of users with and without a referral', async () => {
        const direct = await makeUser('start-direct', true)
        const referred = await makeUser('start-referred', true)
        await recordReferral(referred.id, { source: 'fb1' })

        await markStep(direct.id, 'formShown')
        await markStep(referred.id, 'formShown')
        await markStep(referred.id, 'submitted')

        expect(await getStartFunnel()).toEqual({
            formShown: 2,
            sliderMoved: 0,
            submitted: 1,
            submitFailed: 0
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

    it('stores a visit with no user', async () => {
        await recordVisit({
            source: 'reddit-post1',
            utmSource: 'reddit'
        })

        const rows = await Prisma.referralVisit.findMany()
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
            source: 'reddit-post1',
            utmSource: 'reddit'
        })
    })

    it('keeps the first time of each funnel step', async () => {
        const user = await makeUser('stepper', true)
        await recordReferral(user.id, { source: 'reddit-post1' })

        await markStep(user.id, 'saveDialog')
        const first = await Prisma.userReferral.findFirstOrThrow()
        await markStep(user.id, 'saveDialog')
        await markRegistered(user.id)
        const after = await Prisma.userReferral.findFirstOrThrow()

        expect(first.saveDialogAt).not.toBeNull()
        expect(after.saveDialogAt).toEqual(first.saveDialogAt)
        expect(after.registeredAt).not.toBeNull()
        expect(after.dashboardAt).toBeNull()
    })

    it('ignores a step of a user with no referral', async () => {
        const user = await makeUser('no-referral', true)

        await expect(markStep(user.id, 'dashboard'))
            .resolves.toBeUndefined()
        expect(await Prisma.userReferral.count()).toBe(0)
    })
})
