import {
    formatStatsTable,
    readDateFlag
} from '../../lib/referralStatsReport'

describe('readDateFlag', () => {
    it('reads a date flag', () => {
        expect(readDateFlag(['--from=2026-12-01'], 'from'))
            .toEqual(new Date('2026-12-01'))
    })

    it('returns undefined when the flag is absent', () => {
        expect(readDateFlag(['--to=2026-12-31'], 'from')).toBeUndefined()
    })

    it('throws on a date that does not parse', () => {
        expect(() => readDateFlag(['--from=nope'], 'from'))
            .toThrow('--from is not a valid date')
    })
})

describe('formatStatsTable', () => {
    it('aligns the columns and shows null as a dash', () => {
        const lines = formatStatsTable([
            {
                source: 'reddit-post1',
                utmSource: null,
                utmCampaign: null,
                total: 2,
                guests: 1,
                registered: 1,
                verified: 1,
                deleted: 0
            },
            {
                source: null,
                utmSource: 'launch',
                utmCampaign: 'pulse',
                total: 1,
                guests: 0,
                registered: 1,
                verified: 0,
                deleted: 2
            }
        ])

        expect(lines).toEqual([
            'source        utmSource  utmCampaign  total  guests  registered  verified  deleted',
            'reddit-post1  -          -            2      1       1           1         0',
            '-             launch     pulse        1      0       1           0         2'
        ])
    })
})
