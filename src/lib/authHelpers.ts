import crypto from 'crypto'
import type {
    CookieOptions,
    Response
} from 'express'
import ms from 'ms'

import { authConfig, isDev } from '../../config'
import {
    REMINDER_UNSUB_TOKEN_BYTES,
    SESSION_EXPIRES_IN
} from '../constants/auth/authRules'
import {
    ACCESS_TOKEN_COOKIE_NAME,
    CSRF_COOKIE_NAME
} from '../constants/auth/cookieNames'
import { ErrorCodes } from '../constants/errorCodes'
import { excludedUserFields } from '../constants/excludedUserFields'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import { hourInMs } from '../constants/time'
import { AuthError } from '../errors/AuthError'
import * as authModel from '../models/authModel'
import type {
    NewUserType,
    ServerUserType,
    UserType
} from '../types/data/UserType'

import {
    comparePassword,
    hashPassword
} from './authCrypto'
import { generateCSRFToken } from './authCSRF'

export const getCookiesOptions = (
    remember: boolean
) => ({
    httpOnly: true,
    // The client proxies /api through its own origin, so cookies are first-party
    sameSite: 'lax',
    secure: !isDev,
    maxAge: remember
        ? ms(authConfig.expiresIn)
        : ms(SESSION_EXPIRES_IN)
}) as CookieOptions

// Refreshes only the CSRF secret cookie, for a session whose access token
// stays as it is. Returns the CSRF token the client sends back
export const setCsrfCookie = (
    res: Response,
    remember: boolean
): string => {
    const {
        csrfSecret,
        csrfToken
    } = generateCSRFToken()

    res.cookie(
        CSRF_COOKIE_NAME,
        csrfSecret,
        getCookiesOptions(remember)
    )

    return csrfToken
}

// The session pair: the access token cookie plus the CSRF secret cookie,
// which only lives an hour. Returns the CSRF token the client sends back
export const setSessionCookies = (
    res: Response,
    token: string,
    remember: boolean
): string => {
    const {
        csrfSecret,
        csrfToken
    } = generateCSRFToken()
    const cookiesOptions = getCookiesOptions(remember)

    res.cookie(
        ACCESS_TOKEN_COOKIE_NAME,
        token,
        cookiesOptions
    )
    res.cookie(
        CSRF_COOKIE_NAME,
        csrfSecret,
        {
            ...cookiesOptions,
            maxAge: hourInMs
        }
    )

    return csrfToken
}

export const generateRandomUsername = () => {
    const timestamp = Date.now()
    const random = Math.floor(
        Math.random() * 10000
    )

    return `user${timestamp}${random}`
}

// The time comes from the server, never from the client. Without a tick
// nothing is recorded
export const buildTermsAcceptance = (
    acceptTerms?: boolean,
    termsVersion?: string,
    privacyVersion?: string
): Pick<
    NewUserType,
    'termsAcceptedAt' | 'termsVersion' | 'privacyVersion'
> =>
    acceptTerms
        ? {
            termsAcceptedAt: new Date(),
            termsVersion,
            privacyVersion
        }
        : {}

// Reminder emails need their own opt-in, so this is separate from the terms
// tick. The token goes into the unsubscribe link of every reminder
export const buildReminderConsent = (
    acceptReminderEmails?: boolean
): Pick<
    NewUserType,
    'reminderEmailsConsentAt' | 'reminderUnsubToken'
> =>
    acceptReminderEmails
        ? {
            reminderEmailsConsentAt: new Date(),
            reminderUnsubToken: crypto
                .randomBytes(REMINDER_UNSUB_TOKEN_BYTES)
                .toString('hex')
        }
        : {}

// No consent, or an unsubscribe after it, means no reminder is sent
export const canSendReminderEmail = (
    user: Pick<
        ServerUserType,
        'reminderEmailsConsentAt' | 'reminderEmailsUnsubAt'
    >
): boolean =>
    Boolean(user.reminderEmailsConsentAt)
    && !user.reminderEmailsUnsubAt

// Accounts made before consent was recorded count as not accepted. A guest
// accepts when turning into an account
export const sanitizeUserData = (
    user: ServerUserType
): UserType => ({
    ...Object.fromEntries(
        Object.entries(user).filter(
            ([key]) =>
                !excludedUserFields
                    .includes(
                        key as keyof ServerUserType
                    )
        )
    ) as UserType,
    needsTermsAcceptance:
        !user.isGuest && !user.termsAcceptedAt
})

export const updateUserData = async (
    userId: string,
    updates: {
        firstName?: string
        lastName?: string
        username?: string
        email?: string
    }
): Promise<ServerUserType> => {
    const existingUser = await authModel
        .getUserById(userId)
    if (!existingUser)
        throw new AuthError(
            'User not found!',
            ErrorCodes.NOT_FOUND,
            'id',
            'Not Found',
            HttpStatusCodes.NOT_FOUND
        )

    if (
        updates.email
        && updates.email !== existingUser.email
    ) {
        const emailExists = await authModel
            .getUserByEmailAnyStatus(updates.email)
        if (emailExists)
            throw new AuthError(
                'Email already in use!',
                ErrorCodes.AUTH_CONFLICT,
                'email',
                'Conflict',
                HttpStatusCodes.CONFLICT
            )
    }

    if (
        updates.username
        && updates.username !== existingUser.username
    ) {
        const usernameExists =
            await authModel
                .getUserByUsername(updates.username)
        if (usernameExists)
            throw new AuthError(
                'Username already taken!',
                ErrorCodes.AUTH_CONFLICT,
                'username',
                'Conflict',
                HttpStatusCodes.CONFLICT
            )
    }

    return authModel.updateUser(
        userId,
        updates
    )
}

export const updateUserPassword = async (
    userId: string,
    currentPassword: string,
    newPassword: string
): Promise<ServerUserType> => {
    const user = await authModel
        .getUserById(userId)

    if (!user)
        throw new AuthError(
            'User not found!',
            ErrorCodes.NOT_FOUND,
            'id',
            'Not Found',
            HttpStatusCodes.NOT_FOUND
        )

    const isValidPassword = await comparePassword(
        currentPassword,
        user.password
    )

    if (!isValidPassword)
        throw new AuthError(
            'Invalid current password!',
            ErrorCodes.AUTH_UNAUTHORIZED,
            'currentPassword',
            'Unauthorized',
            HttpStatusCodes.UNAUTHORIZED
        )

    return authModel.updatePassword(
        userId,
        await hashPassword(newPassword)
    )
}