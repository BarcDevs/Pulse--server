import type { Request, Response } from 'express'

import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import * as authController from '../../controllers/authController'
import * as authOTP from '../../lib/authOTP'
import * as launchFunnelTracking from '../../lib/launchFunnelTracking'
import * as referralTracking from '../../lib/referralTracking'
import * as authServices from '../../services/authService'
import {
    createMockRequest,
    createMockResponse,
    createMockUser
} from '../setup/testSetup'

jest.mock('../../services/authService', () => ({
    ...jest.requireActual('../../services/authService'),
    login: jest.fn(),
    signup: jest.fn(),
    getSession: jest.fn(),
    createGuest: jest.fn(),
    resolveGuest: jest.fn(),
    upgradeGuest: jest.fn(),
    recordTermsAcceptance: jest.fn(),
    unsubscribeReminders: jest.fn(),
    getUser: jest.fn(),
    resetPassword: jest.fn(),
    confirmEmail: jest.fn(),
    deactivateUser: jest.fn()
}))

jest.mock('../../lib/launchFunnelTracking', () => ({
    trackLaunchGuest: jest.fn(),
    trackLaunchRegistration: jest.fn()
}))

jest.mock('../../lib/referralTracking', () => ({
    trackReferral: jest.fn()
}))

jest.mock('../../lib/authOTP', () => ({
    ...jest.requireActual('../../lib/authOTP'),
    sendForgotPasswordOTP: jest.fn(),
    sendConfirmEmailOTP: jest.fn(),
    removeResetPasswordOTP: jest.fn(),
    completeEmailConfirmation: jest.fn(),
    checkOtp: jest.fn()
}))

const mockLogin = authServices.login as jest.MockedFunction<
    typeof authServices.login
>

describe('AuthController', () => {
    // ==================== LOGIN ====================
    describe('login', () => {
        it(
            'should login user and set cookies',
            async () => {
                const mockToken = 'mock-jwt-token'
                mockLogin
                    .mockResolvedValue(mockToken)

                const req = createMockRequest({
                    body: {
                        email: 'test@test.com',
                        password: 'Password123!',
                        remember: false
                    }
                }) as unknown as Request

                const res = createMockResponse() as unknown as Response

                await authController.login(req, res)

                expect(mockLogin).toHaveBeenCalledWith(
                    'test@test.com',
                    'Password123!',
                    false,
                    req.ip
                )
                expect(res.cookie).toHaveBeenCalledWith(
                    'accessToken',
                    mockToken,
                    expect.any(Object)
                )
                expect(res.cookie).toHaveBeenCalledWith(
                    '_csrf',
                    expect.any(String),
                    expect.any(Object)
                )
                expect(res.status)
                    .toHaveBeenCalledWith(HttpStatusCodes.OK)
                expect(res.json).not.toHaveBeenCalledWith(
                    expect.objectContaining({
                        data: expect.objectContaining({
                            token: expect.anything()
                        })
                    })
                )
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'user logged in!',
                        data: expect.objectContaining({
                            _csrf: expect.any(String)
                        })
                    })
                )
            }
        )

        it(
            'should throw validation error for invalid email',
            async () => {
                const req = createMockRequest({
                    body: {
                        email: 'invalid-email',
                        password: 'Password123!'
                    }
                }) as unknown as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.login(req, res)
                ).rejects.toThrow()
            }
        )

        it(
            'should throw validation error for missing password',
            async () => {
                const req = createMockRequest({
                    body: {
                        email: 'test@test.com'
                    }
                }) as unknown as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.login(req, res)
                ).rejects.toThrow()
            }
        )
    })

    // ==================== SIGNUP ====================
    describe('signup', () => {
        it('should create new user', async () => {
            const mockUser = createMockUser()
            ;(authServices.signup as jest.Mock)
                .mockResolvedValue(mockUser)

            const req = createMockRequest({
                body: {
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!'
                }
            }) as Request

            const res = createMockResponse() as unknown as Response

            await authController.signup(req, res)

            expect(authServices.signup).toHaveBeenCalledWith(
                expect.objectContaining({
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!',
                    username: expect.any(String)
                })
            )
            expect(res.status)
                .toHaveBeenCalledWith(HttpStatusCodes.CREATED)
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'user created!',
                    data: expect.objectContaining({
                        user: expect.not.objectContaining({
                            password: expect.any(String)
                        })
                    })
                })
            )
        })

        it('should record the terms acceptance with its version', async () => {
            ;(authServices.signup as jest.Mock)
                .mockResolvedValue(createMockUser())

            const req = createMockRequest({
                body: {
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!',
                    acceptTerms: true,
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                }
            }) as Request

            await authController.signup(
                req,
                createMockResponse() as unknown as Response
            )

            expect(authServices.signup).toHaveBeenCalledWith(
                expect.objectContaining({
                    termsAcceptedAt: expect.any(Date),
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                })
            )
            expect(authServices.signup).toHaveBeenCalledWith(
                expect.not.objectContaining({
                    acceptTerms: expect.anything()
                })
            )
        })

        it('should not record acceptance when the box was not ticked', async () => {
            ;(authServices.signup as jest.Mock)
                .mockResolvedValue(createMockUser())
            ;(authServices.signup as jest.Mock).mockClear()

            const req = createMockRequest({
                body: {
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!',
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                }
            }) as Request

            await authController.signup(
                req,
                createMockResponse() as unknown as Response
            )

            expect(authServices.signup).toHaveBeenCalledWith(
                expect.not.objectContaining({
                    termsAcceptedAt: expect.anything()
                })
            )
        })

        it(
            'should use provided username if given',
            async () => {
                const mockUser = createMockUser({
                    username: 'customuser'
                })
                ;(authServices.signup as jest.Mock)
                    .mockResolvedValue(mockUser)

                const req = createMockRequest({
                    body: {
                        firstName: 'John',
                        lastName: 'Doe',
                        username: 'customuser',
                        email: 'john@test.com',
                        password: 'Password123!'
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await authController.signup(req, res)

                expect(authServices.signup).toHaveBeenCalledWith(
                    expect.objectContaining({
                        username: 'customuser'
                    })
                )
            }
        )

        it(
            'should throw validation error for missing firstName',
            async () => {
                const req = createMockRequest({
                    body: {
                        lastName: 'Doe',
                        email: 'john@test.com',
                        password: 'Password123!'
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.signup(req, res)
                ).rejects.toThrow()
            }
        )
    })

    describe('reminder emails consent', () => {
        it('records the reminder opt-in at signup when ticked', async () => {
            ;(authServices.signup as jest.Mock)
                .mockResolvedValue(createMockUser())
            ;(authServices.signup as jest.Mock).mockClear()

            const req = createMockRequest({
                body: {
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!',
                    acceptTerms: true,
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10',
                    acceptReminderEmails: true
                }
            }) as Request

            await authController.signup(
                req,
                createMockResponse() as unknown as Response
            )

            expect(authServices.signup).toHaveBeenCalledWith(
                expect.objectContaining({
                    reminderEmailsConsentAt: expect.any(Date),
                    reminderUnsubToken: expect.stringMatching(/^[0-9a-f]{64}$/)
                })
            )
            expect(authServices.signup).toHaveBeenCalledWith(
                expect.not.objectContaining({
                    acceptReminderEmails: expect.anything()
                })
            )
        })

        it('records no reminder opt-in at signup when not ticked', async () => {
            ;(authServices.signup as jest.Mock)
                .mockResolvedValue(createMockUser())
            ;(authServices.signup as jest.Mock).mockClear()

            const req = createMockRequest({
                body: {
                    firstName: 'John',
                    lastName: 'Doe',
                    email: 'john@test.com',
                    password: 'Password123!',
                    acceptTerms: true,
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                }
            }) as Request

            await authController.signup(
                req,
                createMockResponse() as unknown as Response
            )

            expect(authServices.signup).toHaveBeenCalledWith(
                expect.not.objectContaining({
                    reminderEmailsConsentAt: expect.anything()
                })
            )
        })
    })

    describe('acceptTerms', () => {
        const body = {
            acceptTerms: true,
            termsVersion: '2026-12-09',
            privacyVersion: '2026-12-10'
        }

        it('records both versions and returns the updated user', async () => {
            ;(authServices.getUser as jest.Mock).mockResolvedValue(
                createMockUser({ isGuest: false, termsAcceptedAt: new Date() })
            )
            ;(authServices.recordTermsAcceptance as jest.Mock).mockClear()

            const res = createMockResponse() as unknown as Response

            await authController.acceptTerms(
                createMockRequest({ userId: 'u1', body }) as Request,
                res
            )

            expect(authServices.recordTermsAcceptance).toHaveBeenCalledWith(
                'u1',
                '2026-12-09',
                '2026-12-10',
                {}
            )
            expect(res.status).toHaveBeenCalledWith(HttpStatusCodes.OK)
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: {
                        user: expect.objectContaining({
                            needsTermsAcceptance: false
                        })
                    }
                })
            )
        })

        it('adds the reminder opt-in only when ticked', async () => {
            ;(authServices.getUser as jest.Mock)
                .mockResolvedValue(createMockUser())
            ;(authServices.recordTermsAcceptance as jest.Mock).mockClear()

            await authController.acceptTerms(
                createMockRequest({
                    userId: 'u1',
                    body: { ...body, acceptReminderEmails: true }
                }) as Request,
                createMockResponse() as unknown as Response
            )

            expect(authServices.recordTermsAcceptance).toHaveBeenCalledWith(
                'u1',
                '2026-12-09',
                '2026-12-10',
                expect.objectContaining({
                    reminderEmailsConsentAt: expect.any(Date)
                })
            )
        })

        it('rejects a body without the tick', async () => {
            await expect(
                authController.acceptTerms(
                    createMockRequest({
                        userId: 'u1',
                        body: { ...body, acceptTerms: false }
                    }) as Request,
                    createMockResponse() as unknown as Response
                )
            ).rejects.toThrow()
        })
    })

    describe('unsubscribeReminders', () => {
        const token = 'a'.repeat(64)

        it('unsubscribes with a known token', async () => {
            ;(authServices.unsubscribeReminders as jest.Mock)
                .mockResolvedValue(true)

            const res = createMockResponse() as unknown as Response

            await authController.unsubscribeReminders(
                createMockRequest({ body: { token } }) as Request,
                res
            )

            expect(authServices.unsubscribeReminders)
                .toHaveBeenCalledWith(token)
            expect(res.status).toHaveBeenCalledWith(HttpStatusCodes.OK)
        })

        it('answers not found for an unknown token', async () => {
            ;(authServices.unsubscribeReminders as jest.Mock)
                .mockResolvedValue(false)

            await expect(
                authController.unsubscribeReminders(
                    createMockRequest({ body: { token } }) as Request,
                    createMockResponse() as unknown as Response
                )
            ).rejects.toThrow()
        })

        it('rejects a token of the wrong length', async () => {
            await expect(
                authController.unsubscribeReminders(
                    createMockRequest({ body: { token: 'short' } }) as Request,
                    createMockResponse() as unknown as Response
                )
            ).rejects.toThrow()
        })
    })

    // ==================== LOGOUT ====================
    describe('logout', () => {
        it('should clear accessToken cookie', async () => {
            const req = createMockRequest() as Request
            const res = createMockResponse() as unknown as Response

            await authController.logout(req, res)

            expect(res.clearCookie)
                .toHaveBeenCalledWith('accessToken')
            expect(res.status)
                .toHaveBeenCalledWith(HttpStatusCodes.OK)
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: 'user logged out!'
                })
            )
        })
    })

    // ==================== ME ====================
    describe('me', () => {
        it(
            'should return user info for authenticated user',
            async () => {
                const mockUser = createMockUser()
                ;(authServices.getUser as jest.Mock)
                    .mockResolvedValue(mockUser)

                const req = createMockRequest({
                    userId: 'test-user-id-123'
                }) as Request

                const res = createMockResponse() as unknown as Response

                await authController.me(req, res)

                expect(authServices.getUser).toHaveBeenCalledWith(
                    'id',
                    'test-user-id-123'
                )
                expect(res.status)
                    .toHaveBeenCalledWith(HttpStatusCodes.OK)
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'user info!',
                        data: expect.objectContaining({
                            user: expect.any(Object)
                        })
                    })
                )
            }
        )

        it(
            'should throw unauthorized error for missing userId',
            async () => {
                const req = createMockRequest({
                    userId: undefined
                }) as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.me(req, res)
                ).rejects.toThrow()
            }
        )

        it(
            'should throw unauthorized error for non-existent user',
            async () => {
                ;(authServices.getUser as jest.Mock)
                    .mockResolvedValue(null)

                const req = createMockRequest({
                    userId: 'non-existent-id'
                }) as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.me(req, res)
                ).rejects.toThrow()
            }
        )
    })

    // ==================== GET CSRF TOKEN ====================
    describe('getCsrfToken', () => {
        it(
            'should generate and return CSRF token',
            async () => {
                const req = createMockRequest() as Request
                const res = createMockResponse() as unknown as Response
                res.cookie = jest.fn().mockReturnThis()

                await authController.getCsrfToken(req, res)

                expect(res.cookie).toHaveBeenCalledWith(
                    '_csrf',
                    expect.any(String),
                    expect.any(Object)
                )
                expect(res.status)
                    .toHaveBeenCalledWith(HttpStatusCodes.OK)
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'CSRF token generated!',
                        data: expect.objectContaining({
                            _csrf: expect.any(String)
                        })
                    })
                )
            }
        )
    })

    // ==================== FORGOT PASSWORD ====================
    describe('forgotPassword', () => {
        it('should send OTP email', async () => {
            ;(authOTP.sendForgotPasswordOTP as jest.Mock)
                .mockResolvedValue(123456)

            const req = createMockRequest({
                body: {
                    email: 'test@test.com'
                }
            }) as Request

            const res = createMockResponse() as unknown as Response

            await authController.forgotPassword(req, res)

            expect(authOTP.sendForgotPasswordOTP).toHaveBeenCalledWith(
                'test@test.com'
            )
            expect(res.status)
                .toHaveBeenCalledWith(HttpStatusCodes.OK)
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    message: expect.stringContaining('OTP')
                })
            )
        })

        it(
            'should throw validation error for invalid email',
            async () => {
                const req = createMockRequest({
                    body: {
                        email: 'invalid-email'
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.forgotPassword(req, res)
                ).rejects.toThrow()
            }
        )
    })

    // ==================== CONFIRM EMAIL ====================
    describe('confirmEmail', () => {
        it(
            'should confirm email with valid OTP',
            async () => {
                const futureDate = new Date(
                    Date.now() + 1000 * 60 * 60
                )
                const mockUser = createMockUser({
                    confirmEmailOTP: 123456,
                    confirmEmailExpiration: futureDate
                })
                ;(authServices.getUser as jest.Mock)
                    .mockResolvedValue(mockUser)
            ;(authOTP.checkOtp as jest.Mock)
                .mockResolvedValue(mockUser)
                ;(authServices.confirmEmail as jest.Mock)
                    .mockResolvedValue(true)

                const req = createMockRequest({
                    body: {
                        email: 'test@test.com',
                        OTP: 123456
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await authController.confirmEmail(req, res)

                expect(authServices.getUser).toHaveBeenCalledWith(
                    'email',
                    'test@test.com'
                )
                expect(res.status)
                    .toHaveBeenCalledWith(HttpStatusCodes.CREATED)
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Your email is confirmed!'
                    })
                )
            }
        )

        it('should throw error for invalid OTP', async () => {
            const futureDate = new Date(
                Date.now() + 1000 * 60 * 60
            )
            const mockUser = createMockUser({
                confirmEmailOTP: 123456,
                confirmEmailExpiration: futureDate
            })
            ;(authServices.getUser as jest.Mock)
                .mockResolvedValue(mockUser)
            ;(authOTP.checkOtp as jest.Mock)
                .mockResolvedValue(null)
                ;(authServices.confirmEmail as jest.Mock)
                    .mockResolvedValue(true)

            const req = createMockRequest({
                body: {
                    email: 'test@test.com',
                    OTP: 654321
                }
            }) as Request

            const res = createMockResponse() as unknown as Response

            await expect(
                authController.confirmEmail(req, res)
            ).rejects.toThrow()
        })

        it('should throw error for expired OTP', async () => {
            const pastDate = new Date(
                Date.now() - 1000 * 60 * 60
            )
            const mockUser = createMockUser({
                confirmEmailOTP: 123456,
                confirmEmailExpiration: pastDate
            })
            ;(authServices.getUser as jest.Mock)
                .mockResolvedValue(mockUser)
            ;(authOTP.checkOtp as jest.Mock)
                .mockResolvedValue(null)

            const req = createMockRequest({
                body: {
                    email: 'test@test.com',
                    OTP: 123456
                }
            }) as Request

            const res = createMockResponse() as unknown as Response

            await expect(
                authController.confirmEmail(req, res)
            ).rejects.toThrow()
        })
    })

    // ==================== RESET PASSWORD ====================
    describe('resetPassword', () => {
        it(
            'should reset password with valid OTP',
            async () => {
                const futureDate = new Date(
                    Date.now() + 1000 * 60 * 60
                )
                const mockUser = createMockUser({
                    resetPasswordOTP: 123456,
                    resetPasswordExpiration: futureDate
                })
                ;(authServices.getUser as jest.Mock)
                    .mockResolvedValue(mockUser)
            ;(authOTP.checkOtp as jest.Mock)
                .mockResolvedValue(mockUser)
                ;(authServices.resetPassword as jest.Mock)
                    .mockResolvedValue(mockUser)

                const req = createMockRequest({
                    body: {
                        email: 'test@test.com',
                        newPassword: 'NewPassword1',
                        userOTP: 123456
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await authController.resetPassword(req, res)

                expect(authServices.resetPassword).toHaveBeenCalledWith(
                    mockUser.id,
                    123456,
                    'NewPassword1'
                )
                expect(res.status)
                    .toHaveBeenCalledWith(HttpStatusCodes.OK)
                expect(res.json).toHaveBeenCalledWith(
                    expect.objectContaining({
                        message: 'Password has changed successfully!'
                    })
                )
            }
        )

        it('should throw error for invalid OTP', async () => {
            const futureDate = new Date(
                Date.now() + 1000 * 60 * 60
            )
            const mockUser = createMockUser({
                resetPasswordOTP: 123456,
                resetPasswordExpiration: futureDate
            })
            ;(authServices.getUser as jest.Mock)
                .mockResolvedValue(mockUser)
            ;(authOTP.checkOtp as jest.Mock)
                .mockResolvedValue(null)

            const req = createMockRequest({
                body: {
                    email: 'test@test.com',
                    newPassword: 'NewPassword1',
                    userOTP: 654321
                }
            }) as Request

            const res = createMockResponse() as unknown as Response

            await expect(
                authController.resetPassword(req, res)
            ).rejects.toThrow()
        })

        it(
            'should reject a non-existent user like a wrong code',
            async () => {
                ;(authServices.getUser as jest.Mock)
                    .mockResolvedValue(null)

                const req = createMockRequest({
                    body: {
                        email: 'notfound@test.com',
                        newPassword: 'NewPassword1',
                        userOTP: 123456
                    }
                }) as Request

                const res = createMockResponse() as unknown as Response

                await expect(
                    authController.resetPassword(req, res)
                ).rejects.toThrow()
                expect(res.status).not.toHaveBeenCalled()
            }
        )
    })
    // ==================== GUESTS ====================
    describe('guest sessions', () => {
        const guest = createMockUser({ isGuest: true })
        const mockRes = () => createMockResponse() as unknown as Response

        beforeEach(() => {
            jest.clearAllMocks()
        })

        it('createGuest passes the cookie and IP to the service and sets both cookies for a new guest', async () => {
            ;(authServices.resolveGuest as jest.Mock)
                .mockResolvedValue({ user: guest, created: true })
            const req = createMockRequest({
                cookies: { accessToken: 'old' }
            }) as unknown as Request
            const res = mockRes()

            await authController.createGuest(req, res)

            expect(authServices.resolveGuest)
                .toHaveBeenCalledWith('old', req.ip)
            expect(launchFunnelTracking.trackLaunchGuest)
                .toHaveBeenCalledWith(req)
            expect(referralTracking.trackReferral)
                .toHaveBeenCalledWith(req, res, guest.id)
            expect(res.status).toHaveBeenCalledWith(HttpStatusCodes.CREATED)
            expect(res.cookie).toHaveBeenCalledWith(
                'accessToken',
                expect.any(String),
                expect.objectContaining({ httpOnly: true })
            )
            expect(res.cookie).toHaveBeenCalledWith(
                '_csrf',
                expect.any(String),
                expect.any(Object)
            )
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        user: expect.objectContaining({ isGuest: true }),
                        _csrf: expect.any(String)
                    })
                })
            )
        })

        it('createGuest never returns the password hash', async () => {
            ;(authServices.resolveGuest as jest.Mock)
                .mockResolvedValue({ user: guest, created: true })

            const res = mockRes()
            await authController.createGuest(
                createMockRequest({ cookies: {} }) as unknown as Request,
                res
            )

            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        user: expect.not.objectContaining({
                            password: expect.any(String)
                        })
                    })
                })
            )
        })

        it('createGuest keeps the access token of a reused guest and only refreshes the CSRF cookie', async () => {
            ;(authServices.resolveGuest as jest.Mock)
                .mockResolvedValue({ user: guest, created: false })
            const res = mockRes()

            await authController.createGuest(
                createMockRequest({
                    cookies: { accessToken: 'token' }
                }) as unknown as Request,
                res
            )

            expect(res.status).toHaveBeenCalledWith(HttpStatusCodes.OK)
            expect(launchFunnelTracking.trackLaunchGuest)
                .not.toHaveBeenCalled()
            expect(res.cookie).toHaveBeenCalledTimes(1)
            expect(res.cookie).toHaveBeenCalledWith(
                '_csrf',
                expect.any(String),
                expect.any(Object)
            )
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        _csrf: expect.any(String)
                    })
                })
            )
        })

        it('createGuest lets the service refuse a real-account cookie', async () => {
            ;(authServices.resolveGuest as jest.Mock)
                .mockRejectedValue(new Error('Already signed in!'))

            await expect(authController.createGuest(
                createMockRequest({
                    cookies: { accessToken: 'token' }
                }) as unknown as Request,
                mockRes()
            )).rejects.toThrow('Already signed in!')
        })

        it('upgradeGuest converts the guest and re-issues cookies without mailing anything', async () => {
            const upgraded = createMockUser({ isGuest: false, email: 'new@test.com' })
            ;(authServices.upgradeGuest as jest.Mock).mockResolvedValue(upgraded)
            const req = createMockRequest({
                userId: guest.id,
                isGuest: true,
                body: { email: 'new@test.com', password: 'Mango-Kite-Plum-7!' }
            }) as unknown as Request
            const res = mockRes()

            await authController.upgradeGuest(req, res)

            expect(authServices.upgradeGuest).toHaveBeenCalledWith(
                guest.id,
                expect.objectContaining({ email: 'new@test.com' })
            )
            expect(authOTP.sendConfirmEmailOTP).not.toHaveBeenCalled()
            expect(launchFunnelTracking.trackLaunchRegistration)
                .toHaveBeenCalled()
            expect(referralTracking.trackReferral)
                .toHaveBeenCalledWith(req, res, guest.id, true)
            expect(res.cookie).toHaveBeenCalledWith(
                'accessToken',
                expect.any(String),
                expect.any(Object)
            )
            expect(res.json).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: expect.objectContaining({
                        user: expect.objectContaining({ isGuest: false }),
                        _csrf: expect.any(String)
                    })
                })
            )
        })

        it('upgradeGuest records the terms acceptance and keeps the raw flag out of the update', async () => {
            ;(authServices.upgradeGuest as jest.Mock)
                .mockResolvedValue(createMockUser({ isGuest: false }))
            const req = createMockRequest({
                userId: guest.id,
                isGuest: true,
                body: {
                    email: 'new@test.com',
                    password: 'Mango-Kite-Plum-7!',
                    acceptTerms: true,
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                }
            }) as unknown as Request

            await authController.upgradeGuest(req, mockRes())

            expect(authServices.upgradeGuest).toHaveBeenCalledWith(
                guest.id,
                expect.objectContaining({
                    termsAcceptedAt: expect.any(Date),
                    termsVersion: '2026-12-09',
                    privacyVersion: '2026-12-10'
                })
            )
            expect(authServices.upgradeGuest).toHaveBeenCalledWith(
                guest.id,
                expect.not.objectContaining({
                    acceptTerms: expect.anything()
                })
            )
        })

        it('upgradeGuest does not require a name', async () => {
            ;(authServices.upgradeGuest as jest.Mock)
                .mockResolvedValue(createMockUser({ isGuest: false }))
            const req = createMockRequest({
                userId: guest.id,
                isGuest: true,
                body: { email: 'a@test.com', password: 'Mango-Kite-Plum-7!' }
            }) as unknown as Request

            await expect(authController.upgradeGuest(req, mockRes()))
                .resolves.not.toThrow()
        })

        it('upgradeGuest rejects a real account without touching the service', async () => {
            const req = createMockRequest({
                userId: 'u1',
                isGuest: false,
                body: { email: 'a@test.com', password: 'Mango-Kite-Plum-7!' }
            }) as unknown as Request

            await expect(authController.upgradeGuest(req, mockRes()))
                .rejects.toThrow('Only guest accounts can be upgraded')
            expect(authServices.upgradeGuest).not.toHaveBeenCalled()
        })

        it('upgradeGuest rejects a weak password before converting', async () => {
            const req = createMockRequest({
                userId: guest.id,
                isGuest: true,
                body: { email: 'a@test.com', password: 'abc' }
            }) as unknown as Request

            await expect(authController.upgradeGuest(req, mockRes()))
                .rejects.toThrow()
            expect(authServices.upgradeGuest).not.toHaveBeenCalled()
        })

        it('upgradeGuest rejects an unmailable .invalid address', async () => {
            const req = createMockRequest({
                userId: guest.id,
                isGuest: true,
                body: { email: 'x@guest.invalid', password: 'Mango-Kite-Plum-7!' }
            }) as unknown as Request

            await expect(authController.upgradeGuest(req, mockRes()))
                .rejects.toThrow()
            expect(authServices.upgradeGuest).not.toHaveBeenCalled()
        })
    })
})