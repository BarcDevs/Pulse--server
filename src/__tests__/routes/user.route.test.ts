import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { hashPassword } from '../../lib/authCrypto'
import { prismaMock } from '../setup/jestSetup'
import { mockOtpWrites } from '../setup/mockOtpWrites'
import {
    createAuthenticatedRequest,
    createMockUser,
    withCsrfAuth
} from '../setup/testSetup'

describe('User Routes', () => {
    // ==================== PATCH /users/me ====================
    describe(`PATCH /api/${serverConfig.apiVersion}/users/me`, () => {
        const updateUserEndpoint = `/api/${serverConfig.apiVersion}/users/me`

        it('should update user firstName', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)
            prismaMock.user.update
                .mockResolvedValue({
                    ...mockUser,
                    firstName: 'John'
                } as never)

            const response = await withCsrfAuth(
                supertest(App).patch(updateUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ firstName: 'John' })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(response.body.message).toBe(
                'User updated successfully'
            )
            expect(response.body.data.user.firstName)
                .toBe('John')
        })

        it('should update user lastName', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)
            prismaMock.user.update
                .mockResolvedValue({
                    ...mockUser,
                    lastName: 'Doe'
                } as never)

            const response = await withCsrfAuth(
                supertest(App).patch(updateUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ lastName: 'Doe' })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(response.body.data.user.lastName)
                .toBe('Doe')
        })

        it('should update user username', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValueOnce(mockUser as never)
                .mockResolvedValueOnce(null as never)
            prismaMock.user.update
                .mockResolvedValue({
                    ...mockUser,
                    username: 'newusername'
                } as never)

            const response = await withCsrfAuth(
                supertest(App).patch(updateUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ username: 'newusername' })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(response.body.data.user.username)
                .toBe('newusername')
        })

        it('should update multiple fields at once',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValueOnce(mockUser as never)
                    .mockResolvedValueOnce(null as never)
                    .mockResolvedValueOnce(null as never)
                prismaMock.user.update
                    .mockResolvedValue({
                        ...mockUser,
                        firstName: 'John',
                        lastName: 'Doe',
                        username: 'johndoe'
                    } as never)

                const response = await withCsrfAuth(
                    supertest(App).patch(updateUserEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    firstName: 'John',
                    lastName: 'Doe',
                    username: 'johndoe'
                })

                expect(response.status).toBe(HttpStatusCodes.OK)
                expect(response.body.data.user.firstName)
                    .toBe('John')
                expect(response.body.data.user.lastName)
                    .toBe('Doe')
                expect(response.body.data.user.username)
                    .toBe('johndoe')
            }
        )

        it('should reject duplicate username', async () => {
            const mockUser = createMockUser()
            const otherUser = createMockUser({
                username: 'takenname'
            })
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValueOnce(mockUser as never)
                .mockResolvedValueOnce(otherUser as never)

            const response = await withCsrfAuth(
                supertest(App).patch(updateUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ username: 'takenname' })

            expect(response.status).toBe(HttpStatusCodes.CONFLICT)
            expect(response.body.error[0].error).toContain(
                'Username already taken'
            )
        })

        it('should return 400 for invalid username length',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updateUserEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({ username: 'ab' })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
                expect(response.body.error[0].property)
                    .toBe('username')
            }
        )

        it('should return 400 for username with special characters',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updateUserEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({ username: 'john@doe' })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
                expect(response.body.error[0].property)
                    .toBe('username')
            }
        )

        it('should accept username with underscore',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValueOnce(mockUser as never)
                    .mockResolvedValueOnce(null as never)
                prismaMock.user.update.mockResolvedValue({
                    ...mockUser,
                    username: 'john_doe'
                } as never)

                const response = await withCsrfAuth(
                    supertest(App).patch(updateUserEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({ username: 'john_doe' })

                expect(response.status).toBe(HttpStatusCodes.OK)
                expect(response.body.data.user.username).toBe('john_doe')
            }
        )

        it('should return 401 for unauthenticated request',
            async () => {
                const response = await supertest(App)
                    .patch(updateUserEndpoint)
                    .send({ firstName: 'John' })

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
            }
        )
    })

    // ==================== PATCH /users/password ====================
    describe(`PATCH /api/${serverConfig.apiVersion}/users/password`, () => {
        const updatePasswordEndpoint = `/api/${serverConfig.apiVersion}/users/password`

        it('should update password with valid input',
            async () => {
                const mockUser = createMockUser({
                    password: await hashPassword('OldPassword123!')
                })
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValue(mockUser as never)
                prismaMock.user.update
                    .mockResolvedValue({
                        ...mockUser,
                        passwordUpdatedAt: new Date()
                    } as never)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    currentPassword: 'OldPassword123!',
                    newPassword: 'NewPassword456!'
                })

                expect(response.status).toBe(HttpStatusCodes.OK)
                expect(response.body.message).toBe(
                    'Password updated successfully'
                )
                expect(response.body.data.user).toBeDefined()
                // Old tokens are revoked, so this device gets a fresh one
                expect(response.headers['set-cookie'])
                    .toEqual(expect.arrayContaining([
                        expect.stringMatching(/^accessToken=/)
                    ]))
            }
        )

        it('should reject invalid current password',
            async () => {
                const mockUser = createMockUser({
                    password: await hashPassword('OldPassword123!')
                })
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValue(mockUser as never)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    currentPassword: 'WrongPassword123!',
                    newPassword: 'NewPassword456!'
                })

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
                expect(response.body.error[0].error).toContain(
                    'Invalid current password'
                )
            }
        )

        it('should reject weak new password', async () => {
            const mockUser = createMockUser({
                password: await hashPassword('OldPassword123!')
            })
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            const response = await withCsrfAuth(
                supertest(App).patch(updatePasswordEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({
                currentPassword: 'OldPassword123!',
                newPassword: 'weak'
            })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(response.body.error[0].statusType)
                .toBe('Validation Error')
            expect(response.body.error[0].property)
                .toBe('newPassword')
        })

        it('should reject password without letters',
            async () => {
                const mockUser = createMockUser({
                    password: await hashPassword('OldPassword123!')
                })
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    currentPassword: 'OldPassword123!',
                    newPassword: '12345678'
                })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
            }
        )

        it('should reject password without numbers',
            async () => {
                const mockUser = createMockUser({
                    password: await hashPassword('OldPassword123!')
                })
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    currentPassword: 'OldPassword123!',
                    newPassword: 'OnlyLetters'
                })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
            }
        )

        it('should return 400 for missing currentPassword',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    newPassword: 'NewPassword456!'
                })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
                expect(response.body.error[0].property)
                    .toBe('currentPassword')
            }
        )

        it('should return 400 for missing newPassword',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret,
                    csrfToken
                } = createAuthenticatedRequest(mockUser)

                const response = await withCsrfAuth(
                    supertest(App).patch(updatePasswordEndpoint),
                    token,
                    csrfSecret,
                    csrfToken
                ).send({
                    currentPassword: 'OldPassword123!'
                })

                expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
                expect(response.body.error[0].statusType)
                    .toBe('Validation Error')
                expect(response.body.error[0].property)
                    .toBe('newPassword')
            }
        )

        it('should return 401 for unauthenticated request',
            async () => {
                const response = await supertest(App)
                    .patch(updatePasswordEndpoint)
                    .send({
                        currentPassword: 'OldPassword123!',
                        newPassword: 'NewPassword456!'
                    })

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
            }
        )
    })

    // ==================== DELETE /users/me ====================
    describe(`POST /api/${serverConfig.apiVersion}/users/me/delete-code`, () => {
        const deleteCodeEndpoint = `/api/${serverConfig.apiVersion}/users/me/delete-code`

        it('stores a new code and emails it', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)
            prismaMock.user.update
                .mockResolvedValue(mockUser as never)

            const response = await withCsrfAuth(
                supertest(App).post(deleteCodeEndpoint),
                token,
                csrfSecret,
                csrfToken
            )

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.user.update).toHaveBeenCalledWith(
                expect.objectContaining({
                    where: { id: mockUser.id, active: true },
                    data: {
                        deleteAccountOTP: expect.any(Number),
                        deleteAccountExpiration: expect.any(Date),
                        deleteAccountAttempts: 0
                    }
                })
            )
        })

        it('should return 401 for unauthenticated request', async () => {
            const response = await supertest(App)
                .post(deleteCodeEndpoint)

            expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })
    })

    describe(`DELETE /api/${serverConfig.apiVersion}/users/me`, () => {
        const deleteUserEndpoint = `/api/${serverConfig.apiVersion}/users/me`

        beforeEach(() => mockOtpWrites('findUnique'))

        it('should deactivate user account with the emailed code', async () => {
            const mockUser = createMockUser({
                deleteAccountOTP: 123456,
                deleteAccountExpiration: new Date(Date.now() + 10 * 60000)
            })
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)
            prismaMock.user.update
                .mockResolvedValue({
                    ...mockUser,
                    active: false
                } as never)

            const response = await withCsrfAuth(
                supertest(App).delete(deleteUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ OTP: 123456 })

            expect(response.status).toBe(HttpStatusCodes.OK)
            expect(prismaMock.user.findUnique)
                .toHaveBeenCalledWith({
                    where: { id: mockUser.id },
                    include: {
                        profile: {
                            select: {
                                id: true,
                                image: true,
                                timezone: true,
                                theme: true,
                                language: true,
                                lastCheckInAt: true
                            }
                        }
                    }
                })
            expect(prismaMock.user.updateMany)
                .toHaveBeenCalledWith({
                    where: {
                        id: mockUser.id,
                        active: true,
                        deleteAccountOTP: 123456
                    },
                    data: {
                        active: false,
                        deletedAt: expect.any(Date),
                        deleteAccountOTP: null,
                        deleteAccountExpiration: null,
                        deleteAccountAttempts: 0
                    }
                })

            const cookies = response.headers['set-cookie'] as string[]
            expect(cookies).toBeDefined()
            expect(cookies.some(c => c.startsWith('accessToken=;'))).toBe(true)
            expect(cookies.some(c => c.startsWith('_csrf=;'))).toBe(true)
        })

        it('should return 401 when user not found', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(null as never)

            const response = await withCsrfAuth(
                supertest(App).delete(deleteUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ OTP: 123456 })

            expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
        })

        it('should return 400 without a code', async () => {
            const mockUser = createMockUser()
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)

            const response = await withCsrfAuth(
                supertest(App).delete(deleteUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            )

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.user.update).not.toHaveBeenCalled()
        })

        it('should return 400 and count the attempt for a wrong code', async () => {
            const mockUser = createMockUser({
                deleteAccountOTP: 123456,
                deleteAccountExpiration: new Date(Date.now() + 10 * 60000)
            })
            const {
                token,
                csrfSecret,
                csrfToken
            } = createAuthenticatedRequest(mockUser)

            prismaMock.user.findUnique
                .mockResolvedValue(mockUser as never)

            const response = await withCsrfAuth(
                supertest(App).delete(deleteUserEndpoint),
                token,
                csrfSecret,
                csrfToken
            ).send({ OTP: 999999 })

            expect(response.status).toBe(HttpStatusCodes.BAD_REQUEST)
            expect(prismaMock.user.updateManyAndReturn).toHaveBeenCalledWith(
                expect.objectContaining({
                    data: {
                        deleteAccountAttempts: {
                            increment: 1
                        }
                    }
                })
            )
        })

        it('should return 401 for unauthenticated request',
            async () => {
                const response = await supertest(App)
                    .delete(deleteUserEndpoint)

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
            }
        )

        it('should return 401 when CSRF token is missing',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValue(mockUser as never)

                const response = await supertest(App)
                    .delete(deleteUserEndpoint)
                    .set('Cookie', [
                        `accessToken=${token}`,
                        `_csrf=${csrfSecret}`
                    ])

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
                expect(response.body.error[0].error).toContain(
                    'CSRF'
                )
            }
        )

        it('should return 401 when CSRF token is invalid',
            async () => {
                const mockUser = createMockUser()
                const {
                    token,
                    csrfSecret
                } = createAuthenticatedRequest(mockUser)

                prismaMock.user.findUnique
                    .mockResolvedValue(mockUser as never)

                const response = await supertest(App)
                    .delete(deleteUserEndpoint)
                    .set('Cookie', [
                        `accessToken=${token}`,
                        `_csrf=${csrfSecret}`
                    ])
                    .set('x-csrf-token', 'invalid-token')

                expect(response.status).toBe(HttpStatusCodes.UNAUTHORIZED)
                expect(response.body.error[0].error).toContain(
                    'CSRF'
                )
            }
        )
    })
})