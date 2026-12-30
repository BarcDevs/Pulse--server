import {
    buildFunnel,
    buildStartFunnel,
    type FunnelUserRow,
    isTestSource
} from '../../lib/referralFunnel'

const day = (n: number, hour = 10) => new Date(Date.UTC(2026, 11, n, hour))

const user = (over: Partial<FunnelUserRow>): FunnelUserRow => ({
    id: 'aaaaaaaa-1111',
    source: 'fb1',
    createdAt: day(1),
    registeredAt: null,
    saveDialogAt: null,
    dashboardAt: null,
    isGuest: true,
    hasGoogle: false,
    emailVerified: false,
    checkInDates: [],
    ...over
})

describe('isTestSource', () => {
    it.each(['test', 'Selftest', 'deploy-check', 'GUEST-CHECK'])('flags %s', name => {
        expect(isTestSource(name)).toBe(true)
    })
    it('keeps real and empty sources', () => {
        expect(isTestSource('fb1')).toBe(false)
        expect(isTestSource(null)).toBe(false)
    })
})

describe('buildFunnel', () => {
    it('drops test sources from visits and users', () => {
        const result = buildFunnel(
            [user({ source: 'selftest' }), user({ source: 'fb1' })],
            [{ source: 'deploy-check', visits: 5 }, { source: 'fb1', visits: 3 }]
        )
        expect(result.map(s => s.source)).toEqual(['fb1'])
    })

    it('counts visits that never became a guest', () => {
        const [fb1] = buildFunnel([user({})], [{ source: 'fb1', visits: 9 }])
        expect(fb1.visits).toBe(9)
        expect(fb1.guests).toBe(1)
        expect(fb1.noCheckIn).toBe(1)
    })

    it('counts a later step as reaching earlier ones', () => {
        const [fb1] = buildFunnel(
            [user({ isGuest: false, registeredAt: day(1, 12), dashboardAt: day(1, 13) })],
            []
        )
        expect(fb1).toMatchObject({ checkedIn: 1, saveDialog: 1, signedUp: 1, dashboard: 1, noCheckIn: 0 })
    })

    it('measures D1 and D7 return by calendar day after entry', () => {
        const [fb1] = buildFunnel(
            [user({ checkInDates: [day(1), day(2), day(8)] }), user({ id: 'bbbbbbbb', checkInDates: [day(1)] })],
            []
        )
        expect(fb1.returnedD1).toBe(1)
        expect(fb1.returnedD7).toBe(1)
    })

    it('splits signup by method, counts verified, takes median hours to signup', () => {
        const [fb1] = buildFunnel(
            [
                user({ id: 'a1', isGuest: false, hasGoogle: true, emailVerified: true, registeredAt: day(1, 12) }),
                user({ id: 'a2', isGuest: false, registeredAt: day(1, 14) }),
                user({ id: 'a3', isGuest: false, registeredAt: day(1, 20) })
            ],
            []
        )
        expect(fb1).toMatchObject({ signedUpGoogle: 1, signedUpEmail: 2, emailVerified: 1, medianHoursToSignup: 4 })
    })

    it('never exposes a full id or an email', () => {
        const [fb1] = buildFunnel([user({})], [])
        expect(fb1.referrals[0].id).toHaveLength(8)
        expect(JSON.stringify(fb1)).not.toMatch(/@/)
    })

    it('groups a missing source under a label', () => {
        const [none] = buildFunnel([user({ source: null })], [])
        expect(none.source).toBe('(none)')
    })
})

describe('buildStartFunnel', () => {
    it('totals each step across sources and leaves out test traffic', () => {
        expect(buildStartFunnel([
            { type: 'formShown', source: null, total: 4 },
            { type: 'formShown', source: 'fb1', total: 3 },
            { type: 'formShown', source: 'my-test', total: 9 },
            { type: 'sliderMoved', source: 'fb1', total: 2 }
        ])).toEqual({
            formShown: 7,
            sliderMoved: 2,
            submitted: 0,
            submitFailed: 0
        })
    })
})
