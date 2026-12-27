import * as googleAuthLib from 'google-auth-library'

import { Prisma } from '../../../prisma/generated/prisma/client'
import { ErrorCodes } from '../../constants/errorCodes'
import {
    PRISMA_RECORD_NOT_FOUND,
    PRISMA_UNIQUE_VIOLATION
} from '../../constants/prismaErrorCodes'
import { AuthError } from '../../errors/AuthError'
import { getTimezoneFromIp } from '../../lib/geoLocation'
import * as authModel from '../../models/authModel'
import {
    buildAuthUrl,
    exchangeCodeForTokens,
    fetchGoogleProfile,
    findOrCreateUser,
    handleCallback
} from '../../services/googleOAuthService'
import { sendEmail } from '../../utils/emailSender'
import { prismaMock } from '../setup/jestSetup'
import { createMockUser } from '../setup/testSetup'

jest.mock('../../lib/geoLocation')
jest.mock('../../utils/emailSender')
jest.mock('../../utils/emailTemplates', () => ({
    setPasswordTemplate: (url: string) => url
}))

// OAuth2Client is instantiated at module level in googleOAuthService.
// Define mocks inside the factory to avoid hoisting issues, then expose
// them on the mock module so tests can configure per-call behavior.
jest.mock('google-auth-library', () => {
    const getToken = jest.fn()
    const verifyIdToken = jest.fn()
    const generateAuthUrl = jest.fn()
    return {
        OAuth2Client: jest.fn().mockImplementation(() => ({
            generateAuthUrl,
            getToken,
            verifyIdToken
        })),
        __mocks: { getToken, verifyIdToken, generateAuthUrl }
    }
})
const { getToken: mockGetToken, verifyIdToken: mockVerifyIdToken, generateAuthUrl: mockGenerateAuthUrl } =
    (googleAuthLib as any).__mocks

jest.mock('../../../config', () => ({
    googleOAuthConfig: {
        clientId: 'test-client-id',
        clientSecret: 'test-client-secret',
        redirectUri: 'http://localhost:3000/auth/google/callback'
    }
}))

jest.mock('../../lib/redis/redisClient', () => ({
    getRedisClient: () => null
}))

jest.mock('../../models/authModel', () => ({
    ...jest.requireActual('../../models/authModel'),
    getUserByEmailAnyStatus: jest.fn(),
    getUserByUsername: jest.fn()
}))
jest.mock('../../utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
}))

const mockGoogleProfile = {
    googleId: 'google-sub-123',
    email: 'user@test.com',
    firstName: 'John',
    lastName: 'Doe',
    picture: 'https://example.com/photo.jpg'
}

describe('GoogleOAuthService', () => {
    beforeEach(() => jest.clearAllMocks())

    // ==================== buildAuthUrl ====================
    describe('buildAuthUrl', () => {
        it('calls generateAuthUrl and returns the URL', () => {
            mockGenerateAuthUrl.mockReturnValue('https://accounts.google.com/auth?state=test')

            const url = buildAuthUrl('test-state')

            expect(mockGenerateAuthUrl).toHaveBeenCalledWith(
                expect.objectContaining({
                    state: 'test-state',
                    access_type: 'offline'
                })
            )
            expect(url).toBe('https://accounts.google.com/auth?state=test')
        })
    })

    // ==================== exchangeCodeForTokens ====================
    describe('exchangeCodeForTokens', () => {
        it('returns tokens on success', async () => {
            const tokens = { id_token: 'id-token-123', access_token: 'access-token' }
            mockGetToken.mockResolvedValue({ tokens } as never)

            const result = await exchangeCodeForTokens('auth-code')

            expect(result).toEqual(tokens)
        })

        it('throws AuthError when token exchange fails', async () => {
            mockGetToken.mockRejectedValue(new Error('invalid_grant'))

            await expect(exchangeCodeForTokens('bad-code')).rejects.toThrow(AuthError)
        })
    })

    // ==================== fetchGoogleProfile ====================
    describe('fetchGoogleProfile', () => {
        it('returns profile on successful verification', async () => {
            const payload = {
                sub: 'google-sub-123',
                email: 'user@test.com',
                email_verified: true,
                given_name: 'John',
                family_name: 'Doe',
                picture: 'https://example.com/photo.jpg'
            }
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => payload } as never)

            const profile = await fetchGoogleProfile('id-token')

            expect(profile.googleId).toBe('google-sub-123')
            expect(profile.email).toBe('user@test.com')
            expect(profile.firstName).toBe('John')
        })

        it('throws AuthError when payload is null', async () => {
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => null } as never)

            await expect(fetchGoogleProfile('id-token')).rejects.toThrow(AuthError)
        })

        it('throws AuthError when email is missing', async () => {
            mockVerifyIdToken.mockResolvedValue({
                getPayload: () => ({
                    sub: 'google-sub',
                    email: undefined,
                    email_verified: true
                })
            } as never)

            await expect(fetchGoogleProfile('id-token')).rejects.toThrow(/Email not provided/)
        })

        it('throws AuthError when email is not verified', async () => {
            mockVerifyIdToken.mockResolvedValue({
                getPayload: () => ({
                    sub: 'google-sub',
                    email: 'user@test.com',
                    email_verified: false
                })
            } as never)

            await expect(fetchGoogleProfile('id-token')).rejects.toThrow(/not verified/)
        })

        it('throws AuthError when verifyIdToken throws non-AuthError', async () => {
            mockVerifyIdToken.mockRejectedValue(new Error('Network error'))

            await expect(fetchGoogleProfile('id-token')).rejects.toThrow(AuthError)
        })

        it('re-throws AuthError directly without wrapping', async () => {
            const authErr = new AuthError('Email not provided by Google', ErrorCodes.AUTH_OAUTH, undefined, 'OAuth Error', 401)
            mockVerifyIdToken.mockRejectedValue(authErr)

            await expect(fetchGoogleProfile('id-token')).rejects.toBe(authErr)
        })
    })

    // ==================== findOrCreateUser ====================
    describe('findOrCreateUser', () => {
        it('restores an account pending deletion when found by googleId', async () => {
            const existingUser = createMockUser({
                id: 'google-user-id',
                active: false,
                deletedAt: new Date()
            })
            prismaMock.user.findUnique.mockResolvedValue(existingUser as never)

            prismaMock.user.updateMany.mockResolvedValue({ count: 1 })

            await findOrCreateUser(mockGoogleProfile)

            expect(prismaMock.user.updateMany).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: 'google-user-id' },
                    data: expect.objectContaining({
                        active: true,
                        deletedAt: null
                    })
                })
            )
        })

        it('returns user when found by googleId', async () => {
            const existingUser = createMockUser({ id: 'google-user-id' })
            prismaMock.user.findUnique.mockResolvedValue(existingUser as never)

            const result = await findOrCreateUser(mockGoogleProfile)

            expect(result.id).toBe('google-user-id')
            expect(prismaMock.user.create).not.toHaveBeenCalled()
        })

        it('links googleId to existing email user when no googleId match and email is verified', async () => {
            const emailUser = createMockUser({ id: 'email-user-id', emailVerifiedAt: new Date() })
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(emailUser as never)
            prismaMock.user.update.mockResolvedValue({ ...emailUser, googleId: mockGoogleProfile.googleId } as never)
            prismaMock.profile.findUnique.mockResolvedValue({ image: null } as never)
            prismaMock.profile.update.mockResolvedValue({} as never)

            const result = await findOrCreateUser(mockGoogleProfile)

            expect(result.id).toBe('email-user-id')
            expect(prismaMock.user.update).toHaveBeenCalled()
        })

        it('claims an unverified account: new password, no codes, one email', async () => {
            const emailUser = createMockUser({ id: 'email-user-id', emailVerifiedAt: null })
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(emailUser as never)
            prismaMock.user.updateMany.mockResolvedValue({ count: 1 } as never)
            prismaMock.user.update.mockResolvedValue(emailUser as never)
            prismaMock.profile.findUnique.mockResolvedValue({ image: null } as never)
            prismaMock.profile.update.mockResolvedValue({} as never)

            await findOrCreateUser(mockGoogleProfile)

            const claim = prismaMock.user.updateMany.mock.calls[0][0]
            expect(claim.where).toEqual({ id: 'email-user-id', emailVerifiedAt: null })
            expect(claim.data).toMatchObject({
                password: expect.any(String),
                passwordUpdatedAt: expect.any(Date),
                emailVerifiedAt: expect.any(Date),
                resetPasswordOTP: null,
                confirmEmailOTP: null,
                emailChangeOTP: null,
                pendingEmail: null,
                deleteAccountOTP: null
            })
            expect(sendEmail).toHaveBeenCalledWith(
                emailUser.email,
                expect.any(String),
                expect.stringContaining('/forgot-password'),
                expect.stringContaining('/forgot-password')
            )
        })

        it('still signs in when the set-password email fails', async () => {
            const emailUser = createMockUser({ id: 'email-user-id', emailVerifiedAt: null })
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(emailUser as never)
            prismaMock.user.updateMany.mockResolvedValue({ count: 1 } as never)
            prismaMock.user.update.mockResolvedValue(emailUser as never)
            prismaMock.profile.findUnique.mockResolvedValue({ image: null } as never)
            prismaMock.profile.update.mockResolvedValue({} as never)
            jest.mocked(sendEmail).mockRejectedValueOnce(new Error('mail down'))

            await expect(findOrCreateUser(mockGoogleProfile))
                .resolves.toMatchObject({ id: 'email-user-id' })
        })

        it('creates new user when no existing match found', async () => {
            const newUser = createMockUser({ id: 'new-user-id' })
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByUsername').mockResolvedValue(null as never)
            prismaMock.user.create.mockResolvedValue(newUser as never)
            prismaMock.profile.create.mockResolvedValue({} as never)

            const result = await findOrCreateUser(mockGoogleProfile)

            expect(prismaMock.user.create).toHaveBeenCalled()
            expect(result.id).toBe('new-user-id')
        })

        it('throws AuthError when all username generation attempts are exhausted', async () => {
            const existingUser = createMockUser()
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(null as never)
            // All attempts (base + 10 retries) return a taken username
            jest.spyOn(authModel, 'getUserByUsername')
                .mockResolvedValue(existingUser as never)

            await expect(
                findOrCreateUser(mockGoogleProfile)
            ).rejects.toThrow(AuthError)
        })

        it('propagates transaction error when createGoogleUser fails', async () => {
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByUsername').mockResolvedValue(null as never)
            prismaMock.user.create.mockRejectedValue(new Error('DB error'))

            await expect(
                findOrCreateUser(mockGoogleProfile)
            ).rejects.toThrow('DB error')
        })

        describe('with a guest session', () => {
            const guestRow = createMockUser({ id: 'guest-id', isGuest: false })

            const noMatches = () => {
                prismaMock.user.findUnique.mockResolvedValue(null as never)
                jest.spyOn(authModel, 'getUserByEmailAnyStatus')
                    .mockResolvedValue(null as never)
                jest.spyOn(authModel, 'getUserByUsername')
                    .mockResolvedValue(null as never)
            }

            it('converts the guest row to the Google identity instead of creating a user', async () => {
                noMatches()
                prismaMock.user.update.mockResolvedValue(guestRow as never)

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('guest-id')
                expect(prismaMock.user.create).not.toHaveBeenCalled()

                const args = prismaMock.user.update.mock.calls[0][0]
                expect(args.where).toEqual({
                    id: 'guest-id',
                    active: true,
                    isGuest: true
                })
                expect(args.data).toMatchObject({
                    email: mockGoogleProfile.email,
                    googleId: mockGoogleProfile.googleId,
                    firstName: 'John',
                    lastName: 'Doe',
                    isGuest: false,
                    profile: { update: { image: mockGoogleProfile.picture } }
                })
                expect(args.data.emailVerifiedAt).toBeInstanceOf(Date)
                expect(args.data.passwordUpdatedAt).toBeInstanceOf(Date)
            })

            it('gives the converted account an unguessable password', async () => {
                noMatches()
                prismaMock.user.update.mockResolvedValue(guestRow as never)

                await findOrCreateUser(mockGoogleProfile, 'guest-id')

                const { password } = prismaMock.user.update.mock.calls[0][0].data
                expect(password).toEqual(expect.stringMatching(/^\$2[aby]\$/))
            })

            it('signs in to the account that already has this Google id and leaves the guest alone', async () => {
                const existing = createMockUser({ id: 'google-user-id' })
                prismaMock.user.findUnique.mockResolvedValue(existing as never)

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('google-user-id')
                expect(prismaMock.user.update).not.toHaveBeenCalled()
                expect(prismaMock.user.create).not.toHaveBeenCalled()
            })

            it('links Google to a verified email account and leaves the guest alone', async () => {
                const emailUser = createMockUser({
                    id: 'email-user-id',
                    emailVerifiedAt: new Date()
                })
                prismaMock.user.findUnique.mockResolvedValue(null as never)
                jest.spyOn(authModel, 'getUserByEmailAnyStatus')
                    .mockResolvedValue(emailUser as never)
                prismaMock.user.update.mockResolvedValue(emailUser as never)
                prismaMock.profile.findUnique.mockResolvedValue({ image: null } as never)
                prismaMock.profile.update.mockResolvedValue({} as never)

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('email-user-id')
                expect(prismaMock.user.update).toHaveBeenCalledTimes(1)
                expect(prismaMock.user.update.mock.calls[0][0].where)
                    .toMatchObject({ id: 'email-user-id' })
            })

            it('creates a new user when the guest row is gone or already converted', async () => {
                noMatches()
                prismaMock.user.update.mockRejectedValue(
                    new Prisma.PrismaClientKnownRequestError('missing', {
                        code: PRISMA_RECORD_NOT_FOUND,
                        clientVersion: 'test'
                    })
                )
                prismaMock.user.create.mockResolvedValue(
                    createMockUser({ id: 'new-user-id' }) as never
                )
                prismaMock.profile.create.mockResolvedValue({} as never)

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('new-user-id')
            })

            it('signs in to the account a parallel callback just made from the same guest', async () => {
                const converted = createMockUser({ id: 'guest-id' })
                prismaMock.user.findUnique
                    .mockResolvedValueOnce(null as never)
                    .mockResolvedValueOnce(converted as never)
                jest.spyOn(authModel, 'getUserByEmailAnyStatus')
                    .mockResolvedValue(null as never)
                jest.spyOn(authModel, 'getUserByUsername')
                    .mockResolvedValue(null as never)
                prismaMock.user.update.mockRejectedValue(
                    new Prisma.PrismaClientKnownRequestError('missing', {
                        code: PRISMA_RECORD_NOT_FOUND,
                        clientVersion: 'test'
                    })
                )

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('guest-id')
                expect(prismaMock.user.create).not.toHaveBeenCalled()
            })

            it('looks the account up again when a unique value was taken meanwhile', async () => {
                const taken = createMockUser({ id: 'google-user-id' })
                prismaMock.user.findUnique
                    .mockResolvedValueOnce(null as never)
                    .mockResolvedValueOnce(taken as never)
                jest.spyOn(authModel, 'getUserByEmailAnyStatus')
                    .mockResolvedValue(null as never)
                jest.spyOn(authModel, 'getUserByUsername')
                    .mockResolvedValue(null as never)
                prismaMock.user.update.mockRejectedValue(
                    new Prisma.PrismaClientKnownRequestError('unique', {
                        code: PRISMA_UNIQUE_VIOLATION,
                        clientVersion: 'test'
                    })
                )

                const result = await findOrCreateUser(mockGoogleProfile, 'guest-id')

                expect(result.id).toBe('google-user-id')
                expect(prismaMock.user.create).not.toHaveBeenCalled()
            })

            it('propagates any other conversion error', async () => {
                noMatches()
                prismaMock.user.update.mockRejectedValue(new Error('DB error'))

                await expect(
                    findOrCreateUser(mockGoogleProfile, 'guest-id')
                ).rejects.toThrow('DB error')
                expect(prismaMock.user.create).not.toHaveBeenCalled()
            })

            it('omits the profile image update when Google sends no picture', async () => {
                noMatches()
                prismaMock.user.update.mockResolvedValue(guestRow as never)

                await findOrCreateUser(
                    { ...mockGoogleProfile, picture: null },
                    'guest-id'
                )

                expect(prismaMock.user.update.mock.calls[0][0].data)
                    .not.toHaveProperty('profile')
            })
        })

        it('propagates transaction error when linkGoogleId fails', async () => {
            const emailUser = createMockUser({ id: 'email-user-id', emailVerifiedAt: new Date() })
            prismaMock.user.findUnique.mockResolvedValue(null as never)
            jest.spyOn(authModel, 'getUserByEmailAnyStatus').mockResolvedValue(emailUser as never)
            prismaMock.user.update.mockRejectedValue(new Error('DB error'))

            await expect(
                findOrCreateUser(mockGoogleProfile)
            ).rejects.toThrow('DB error')
        })
    })

    // ==================== handleCallback ====================
    describe('handleCallback', () => {
        const validPayload = {
            sub: 'google-sub-123',
            email: 'user@test.com',
            email_verified: true,
            given_name: 'John',
            family_name: 'Doe',
            picture: 'https://example.com/photo.jpg'
        }

        it('returns user on successful OAuth flow', async () => {
            const tokens = { id_token: 'valid-id-token', access_token: 'access' }
            mockGetToken.mockResolvedValue({ tokens } as never)
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => validPayload } as never)
            const user = createMockUser({ id: 'callback-user' })
            prismaMock.user.findUnique.mockResolvedValue(user as never)

            const result = await handleCallback('auth-code')

            expect(result.id).toBe('callback-user')
        })

        it('throws AuthError when id_token is missing from token response', async () => {
            mockGetToken.mockResolvedValue({ tokens: { access_token: 'access', id_token: null } } as never)

            await expect(handleCallback('auth-code')).rejects.toThrow(AuthError)
        })

        it('propagates AuthError from token exchange failure', async () => {
            mockGetToken.mockRejectedValue(new Error('invalid_grant'))

            await expect(handleCallback('bad-code')).rejects.toThrow(AuthError)
        })

        // ==================== timezone auto-detect ====================
        it('does not update profile timezone when ip is not provided', async () => {
            const tokens = { id_token: 'valid-id-token', access_token: 'access' }
            mockGetToken.mockResolvedValue({ tokens } as never)
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => validPayload } as never)
            const user = createMockUser({ id: 'callback-user' })
            prismaMock.user.findUnique.mockResolvedValue(user as never)
            prismaMock.profile.findUnique.mockResolvedValue({ timezone: 'Asia/Jerusalem' } as never)

            await handleCallback('auth-code')

            expect(prismaMock.profile.update).not.toHaveBeenCalled()
        })

        it('does not update profile timezone when geoip returns null', async () => {
            const tokens = { id_token: 'valid-id-token', access_token: 'access' }
            mockGetToken.mockResolvedValue({ tokens } as never)
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => validPayload } as never)
            const user = createMockUser({ id: 'callback-user' })
            prismaMock.user.findUnique.mockResolvedValue(user as never)
            prismaMock.profile.findUnique.mockResolvedValue({ timezone: 'Asia/Jerusalem' } as never)
            jest.mocked(getTimezoneFromIp).mockReturnValue(null as never)

            await handleCallback('auth-code', '1.2.3.4')

            expect(prismaMock.profile.update).not.toHaveBeenCalled()
        })

        it('does not update profile timezone when detected timezone matches current', async () => {
            const tokens = { id_token: 'valid-id-token', access_token: 'access' }
            mockGetToken.mockResolvedValue({ tokens } as never)
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => validPayload } as never)
            const user = createMockUser({ id: 'callback-user' })
            prismaMock.user.findUnique.mockResolvedValue(user as never)
            prismaMock.profile.findUnique.mockResolvedValue({ timezone: 'America/New_York' } as never)
            jest.mocked(getTimezoneFromIp).mockReturnValue('America/New_York')

            await handleCallback('auth-code', '1.2.3.4')

            expect(prismaMock.profile.update).not.toHaveBeenCalled()
        })

        it('updates profile timezone when detected timezone differs from current', async () => {
            const tokens = { id_token: 'valid-id-token', access_token: 'access' }
            mockGetToken.mockResolvedValue({ tokens } as never)
            mockVerifyIdToken.mockResolvedValue({ getPayload: () => validPayload } as never)
            const user = createMockUser({ id: 'callback-user' })
            prismaMock.user.findUnique.mockResolvedValue(user as never)
            prismaMock.profile.findUnique.mockResolvedValue({ timezone: 'Asia/Jerusalem' } as never)
            prismaMock.profile.update.mockResolvedValue({} as never)
            jest.mocked(getTimezoneFromIp).mockReturnValue('America/New_York')

            await handleCallback('auth-code', '1.2.3.4')

            expect(prismaMock.profile.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { userId: 'callback-user' },
                    data: { timezone: 'America/New_York' }
                })
            )
        })
    })
})
