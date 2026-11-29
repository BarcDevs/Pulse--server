import * as referralModel from '../../models/referralModel'
import { prismaMock } from '../setup/jestSetup'

describe('referralModel', () => {
    describe('createIfAbsent', () => {
        it('upserts with an empty update so the first source wins', async () => {
            prismaMock.userReferral.upsert.mockResolvedValue({} as never)

            await referralModel.createIfAbsent('user-1', 'reddit-post1')

            expect(prismaMock.userReferral.upsert).toHaveBeenCalledWith({
                where: { userId: 'user-1' },
                create: {
                    userId: 'user-1',
                    source: 'reddit-post1'
                },
                update: {}
            })
        })
    })
})
