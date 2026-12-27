import { getUserByEmailAnyStatus } from '../../models/authModel'
import Prisma from '../../utils/prismaClient'

describe('email lookup', () => {
    beforeEach(async () => {
        await Prisma.user.create({
            data: {
                email: 'john.smith@test.com',
                username: 'john_smith_lookup',
                firstName: 'John',
                lastName: 'Smith',
                password: 'hash'
            }
        })
    })

    it('finds the address whatever its case', async () => {
        const user = await getUserByEmailAnyStatus('John.Smith@TEST.com')

        expect(user?.email).toBe('john.smith@test.com')
    })

    it.each([
        'john_smith@test.com',
        '__________@test.com',
        '%@test.com',
        'john\\.smith@test.com'
    ])('never treats %s as a pattern', async (email) => {
        expect(await getUserByEmailAnyStatus(email)).toBeNull()
    })
})
