import * as referralModel from '../../models/referralModel'
import { prismaMock } from '../setup/jestSetup'

describe('referralModel', () => {
    describe('createIfAbsent', () => {
        it('upserts with an empty update so the first touch wins', async () => {
            prismaMock.userReferral.upsert.mockResolvedValue({} as never)

            await referralModel.createIfAbsent(
                'user-1',
                {
                    source: 'reddit-post1',
                    utmCampaign: 'launch'
                }
            )

            expect(prismaMock.userReferral.upsert).toHaveBeenCalledWith({
                where: { userId: 'user-1' },
                create: {
                    userId: 'user-1',
                    source: 'reddit-post1',
                    utmCampaign: 'launch'
                },
                update: {}
            })
        })
    })

    describe('getStats', () => {
        it('queries the range and returns the grouped rows', async () => {
            const rows = [{
                source: 'reddit-post1',
                utmSource: null,
                utmCampaign: null,
                total: 3,
                guests: 1,
                registered: 2,
                verified: 1,
                deleted: 0
            }]
            prismaMock.$queryRaw.mockResolvedValue(rows as never)

            const result = await referralModel.getStats(
                new Date('2026-11-01'),
                new Date('2026-11-30')
            )

            expect(result).toEqual(rows)
            expect(prismaMock.$queryRaw).toHaveBeenCalledTimes(1)
        })
    })
})
