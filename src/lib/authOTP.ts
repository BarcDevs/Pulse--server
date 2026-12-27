import { randomInt } from 'crypto'
import ms from 'ms'

import { authConfig } from '../../config'
import { brandConfig } from '../config/app'
import type { OtpFlow } from '../constants/auth/otpFlows'
import { otpFlows } from '../constants/auth/otpFlows'
import { errorFactory } from '../errors/factory/ErrorFactory'
import { getMessages } from '../locales'
import * as authModel from '../models/authModel'
import type { ServerUserType } from '../types/data/UserType'
import { sendEmail } from '../utils/emailSender'
import {
    changeEmailTemplate,
    confirmEmailTemplate,
    deleteAccountTemplate,
    resetPasswordTemplate
} from '../utils/emailTemplates'
import { t } from '../utils/i18n'

export const generateOTP = (): {
    otp: number
    expiration: Date
} => {
    const otp = randomInt(100000, 1000000)
    const expiration = new Date(
        Date.now() + ms(authConfig.otp_expiration)
    )

    return { otp, expiration }
}

export const verifyOTP = (
    stored: number,
    expiration: Date,
    input: number
): boolean => {
    const now = new Date()
    return (
        now < expiration
        && stored === +input
    )
}

// The only way to check a code. Returns the row the attempt was counted on,
// or null for a wrong, expired, missing or exhausted code
export const checkOtp = async (
    userId: string,
    flow: OtpFlow,
    input: number
): Promise<ServerUserType | null> => {
    const user = await authModel.reserveOtpAttempt(userId, flow)
    if (!user) return null

    const code = user[flow.code]!
    if (verifyOTP(code, user[flow.expiration]!, input))
        return user

    if (user[flow.attempts] >= flow.maxAttempts)
        await authModel.consumeOtp(userId, flow, code)

    return null
}

// Checks without using the code up, so a correct one does not cost an attempt
export const assertResetPasswordOTP = async (
    userId: string,
    userOTP: number
): Promise<void> => {
    const user = await checkOtp(
        userId,
        otpFlows.resetPassword,
        userOTP
    )
    if (!user)
        throw errorFactory.auth.resetPassword()

    await authModel.refundOtpAttempt(
        userId,
        otpFlows.resetPassword,
        user.resetPasswordOTP!
    )
}

export const sendForgotPasswordOTP = async (
    email: string
): Promise<boolean | number> => {
    const user =
        await authModel.getUserByEmail(email)

    if (!user) return false

    const { otp, expiration } = generateOTP()

    await authModel.setUserOTP(
        user.id,
        {
            resetPasswordOTP: otp,
            resetPasswordExpiration: expiration,
            resetPasswordAttempts: 0
        }
    )

    const lang = user.profile?.language
    const messages = getMessages(lang).emails.resetPassword
    await sendEmail(
        user.email,
        t(messages.subject, { brandName: brandConfig.brandName }),
        t(messages.body, { otp, brandName: brandConfig.brandName }),
        resetPasswordTemplate(otp, lang)
    )

    return otp
}

export const sendConfirmEmailOTP = async (
    email: string
): Promise<boolean | number> => {
    const user =
        await authModel.getUserByEmail(email)

    if (!user) return false

    const { otp, expiration } = generateOTP()

    await authModel.setConfirmEmailOTP(
        user.id,
        {
            confirmEmailOTP: otp,
            confirmEmailExpiration: expiration,
            confirmEmailAttempts: 0
        }
    )

    const lang = user.profile?.language
    const messages = getMessages(lang).emails.confirmEmail
    await sendEmail(
        user.email,
        t(messages.subject, { brandName: brandConfig.brandName }),
        t(messages.body, { otp, brandName: brandConfig.brandName }),
        confirmEmailTemplate(otp, lang)
    )

    return otp
}

export const sendEmailChangeOTP = async (
    userId: string,
    newEmail: string,
    language?: string | null
): Promise<number> => {
    const { otp, expiration } = generateOTP()

    await authModel.setEmailChangeOTP(userId, {
        pendingEmail: newEmail,
        emailChangeOTP: otp,
        emailChangeExpiration: expiration,
        emailChangeAttempts: 0
    })

    const messages = getMessages(language).emails.changeEmail
    await sendEmail(
        newEmail,
        t(messages.subject, { brandName: brandConfig.brandName }),
        t(messages.body, { otp, brandName: brandConfig.brandName }),
        changeEmailTemplate(otp, language)
    )

    return otp
}

// Proves control of the account's inbox, so a stolen session alone can't
// delete the account. Works for Google-only users, who never saw their
// generated password
export const sendDeleteAccountOTP = async (
    user: ServerUserType
): Promise<number> => {
    const { otp, expiration } = generateOTP()

    await authModel.setDeleteAccountOTP(user.id, {
        deleteAccountOTP: otp,
        deleteAccountExpiration: expiration,
        deleteAccountAttempts: 0
    })

    const lang = user.profile?.language
    const messages = getMessages(lang).emails.deleteAccount
    await sendEmail(
        user.email,
        t(messages.subject, { brandName: brandConfig.brandName }),
        t(messages.body, { otp, brandName: brandConfig.brandName }),
        deleteAccountTemplate(otp, lang)
    )

    return otp
}
