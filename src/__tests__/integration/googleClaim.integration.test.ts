import * as authModel from '../../models/authModel'
import { findOrCreateUser } from '../../services/googleOAuthService'
import Prisma from '../../utils/prismaClient'

jest.mock('../../utils/emailSender')

it('hands an unverified account to the Google owner of its address', async () => {
    const before = await Prisma.user.create({
        data: {
            email: 'claim@test.com',
            username: 'claim_lookup',
            firstName: 'Pre',
            lastName: 'Registered',
            password: 'stranger-hash',
            resetPasswordOTP: 123456,
            pendingEmail: 'stranger@test.com',
            profile: { create: {} }
        }
    })

    await findOrCreateUser({
        googleId: 'google-claim-1',
        email: 'claim@test.com',
        firstName: 'Real',
        lastName: 'Owner',
        picture: null
    })

    const after = await authModel.getUserByGoogleIdAnyStatus('google-claim-1')
    expect(after?.id).toBe(before.id)
    expect(after?.password).not.toBe('stranger-hash')
    expect(after).toMatchObject({ resetPasswordOTP: null, pendingEmail: null })
    expect(after?.emailVerifiedAt).not.toBeNull()
    expect(after!.passwordUpdatedAt.getTime())
        .toBeGreaterThan(before.passwordUpdatedAt.getTime())
})
