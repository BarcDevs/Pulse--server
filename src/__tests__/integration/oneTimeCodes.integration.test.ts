import Csrf from 'csrf'
import supertest from 'supertest'

import { serverConfig } from '../../../config'
import App from '../../app'
import {
    MAX_CONFIRM_EMAIL_ATTEMPTS,
    MAX_DELETE_ACCOUNT_ATTEMPTS,
    MAX_EMAIL_CHANGE_ATTEMPTS,
    MAX_RESET_PASSWORD_ATTEMPTS
} from '../../constants/auth/authRules'
import { HttpStatusCodes } from '../../constants/httpStatusCodes'
import { hourInMs } from '../../constants/time'
import { createToken } from '../../lib/authCrypto'
import Prisma from '../../utils/prismaClient'

const AUTH_URL = `/api/${serverConfig.apiVersion}/auth`
const ME_URL = `/api/${serverConfig.apiVersion}/users/me`

const CODE = 123456
const WRONG_CODE = 654321
const BURST = 20
const NEW_PASSWORD = 'NewPassword123!'

const csrfLib = new Csrf()

let userCounter = 0

const setupUser = async (codes: Record<string, unknown>) => {
    userCounter++
    const email = `codes${userCounter}@test.com`
    await supertest(App)
        .post(`${AUTH_URL}/signup`)
        .send({
            firstName: 'Code',
            lastName: 'Tester',
            email,
            password: 'Password123!',
            acceptTerms: true,
            termsVersion: 'test',
            privacyVersion: 'test'
        })

    return Prisma.user.update({
        where: { email },
        data: codes
    })
}

const inOneHour = () => new Date(Date.now() + hourInMs)

type UserRow = Awaited<ReturnType<typeof setupUser>>

const signedIn = (
    test: supertest.Test,
    user: UserRow
) => {
    const csrfSecret = csrfLib.secretSync()

    return test
        .set('Cookie', [
            `accessToken=${createToken(user)}`,
            `_csrf=${csrfSecret}`
        ])
        .set('x-csrf-token', csrfLib.create(csrfSecret))
}

const burst = (send: () => supertest.Test) =>
    Promise.all(Array.from({ length: BURST }, send))

const succeeded = (responses: supertest.Response[]) =>
    responses.filter(({ status }) => status < HttpStatusCodes.BAD_REQUEST)

const reload = ({ id }: UserRow) =>
    Prisma.user.findUniqueOrThrow({ where: { id } })

describe('One-time codes under parallel requests', () => {
    describe('parallel wrong codes', () => {
        it('reset password counts no more than the limit', async () => {
            const user = await setupUser({
                resetPasswordOTP: CODE,
                resetPasswordExpiration: inOneHour()
            })

            await burst(() => supertest(App)
                .put(`${AUTH_URL}/reset-password`)
                .send({
                    email: user.email,
                    userOTP: WRONG_CODE,
                    newPassword: NEW_PASSWORD
                }))

            const row = await reload(user)
            expect(row.resetPasswordAttempts).toBeLessThanOrEqual(MAX_RESET_PASSWORD_ATTEMPTS)
            expect(row.resetPasswordOTP).toBeNull()
        })

        it('confirm email counts no more than the limit', async () => {
            const user = await setupUser({
                confirmEmailOTP: CODE,
                confirmEmailExpiration: inOneHour()
            })

            await burst(() => supertest(App)
                .post(`${AUTH_URL}/confirm-email`)
                .send({ email: user.email, OTP: WRONG_CODE }))

            const row = await reload(user)
            expect(row.confirmEmailAttempts).toBeLessThanOrEqual(MAX_CONFIRM_EMAIL_ATTEMPTS)
            expect(row.confirmEmailOTP).toBeNull()
        })

        it('email change counts no more than the limit', async () => {
            const user = await setupUser({
                pendingEmail: 'next-wrong@test.com',
                emailChangeOTP: CODE,
                emailChangeExpiration: inOneHour()
            })

            await burst(() => signedIn(
                supertest(App).post(`${AUTH_URL}/confirm-email-change`),
                user
            ).send({ OTP: WRONG_CODE }))

            const row = await reload(user)
            expect(row.emailChangeAttempts).toBeLessThanOrEqual(MAX_EMAIL_CHANGE_ATTEMPTS)
            expect(row.emailChangeOTP).toBeNull()
        })

        it('account deletion counts no more than the limit', async () => {
            const user = await setupUser({
                deleteAccountOTP: CODE,
                deleteAccountExpiration: inOneHour()
            })

            await burst(() => signedIn(
                supertest(App).delete(ME_URL),
                user
            ).send({ OTP: WRONG_CODE }))

            const row = await reload(user)
            expect(row.deleteAccountAttempts).toBeLessThanOrEqual(MAX_DELETE_ACCOUNT_ATTEMPTS)
            expect(row.deleteAccountOTP).toBeNull()
            expect(row.active).toBe(true)
        })
    })

    describe('a correct code', () => {
        it('resets the password only once', async () => {
            const user = await setupUser({
                resetPasswordOTP: CODE,
                resetPasswordExpiration: inOneHour()
            })

            const responses = await burst(() => supertest(App)
                .put(`${AUTH_URL}/reset-password`)
                .send({
                    email: user.email,
                    userOTP: CODE,
                    newPassword: NEW_PASSWORD
                }))

            expect(succeeded(responses)).toHaveLength(1)
        })

        it('survives verification after earlier failures', async () => {
            const user = await setupUser({
                resetPasswordOTP: CODE,
                resetPasswordExpiration: inOneHour(),
                resetPasswordAttempts: MAX_RESET_PASSWORD_ATTEMPTS - 1
            })

            const verified = await supertest(App)
                .post(`${AUTH_URL}/verify-reset-code`)
                .send({ email: user.email, userOTP: CODE })
            const reset = await supertest(App)
                .put(`${AUTH_URL}/reset-password`)
                .send({
                    email: user.email,
                    userOTP: CODE,
                    newPassword: NEW_PASSWORD
                })

            expect(verified.status).toBe(HttpStatusCodes.OK)
            expect(reset.status).toBe(HttpStatusCodes.OK)
        })
    })
})
