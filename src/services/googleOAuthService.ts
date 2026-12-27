import crypto from 'crypto'
import { OAuth2Client } from 'google-auth-library'

import { googleOAuthConfig } from '../../config'
import { Prisma } from '../../prisma/generated/prisma/client'
import { ErrorCodes } from '../constants/errorCodes'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import {
    PRISMA_RECORD_NOT_FOUND,
    PRISMA_UNIQUE_VIOLATION
} from '../constants/prismaErrorCodes'
import { AuthError } from '../errors/AuthError'
import { hashPassword } from '../lib/authCrypto'
import { getMessages } from '../locales'
import * as authModel from '../models/authModel'
import * as profileModel from '../models/profileModel'
import type { ServerUserType } from '../types/data/UserType'
import { sendEmail } from '../utils/emailSender'
import { setPasswordTemplate } from '../utils/emailTemplates'
import { t } from '../utils/i18n'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

import {
    applyDetectedTimezone,
    restoreIfPendingDeletion
} from './authService'

const oAuth2Client = new OAuth2Client(
    googleOAuthConfig.clientId,
    googleOAuthConfig.clientSecret,
    googleOAuthConfig.redirectUri
)

export type GoogleProfile = {
    googleId: string
    email: string
    firstName: string
    lastName: string
    picture: string | null
}

export const buildAuthUrl = (state: string): string =>
    oAuth2Client.generateAuthUrl({
        access_type: 'offline',
        scope: [
            'openid',
            'email',
            'profile'
        ],
        state,
        prompt: 'consent'
    })

export const exchangeCodeForTokens = async (
    code: string
) => {
    try {
        const { tokens } =
            await oAuth2Client.getToken(code)
        return tokens
    } catch (error) {
        logger.error(`[GoogleOAuth] Token exchange failed: ${error}`)
        throw new AuthError(
            'Failed to authenticate with Google',
            ErrorCodes.AUTH_OAUTH,
            undefined,
            'OAuth Error',
            HttpStatusCodes.UNAUTHORIZED
        )
    }
}

export const fetchGoogleProfile = async (
    idToken: string
): Promise<GoogleProfile> => {
    try {
        const ticket = await oAuth2Client.verifyIdToken({
            idToken,
            audience: googleOAuthConfig.clientId
        })

        const payload = ticket.getPayload()

        if (!payload)
            throw new AuthError(
                'Failed to retrieve Google profile',
                ErrorCodes.AUTH_OAUTH,
                undefined,
                'OAuth Error',
                HttpStatusCodes.UNAUTHORIZED
            )

        if (!payload.email)
            throw new AuthError(
                'Email not provided by Google',
                ErrorCodes.AUTH_OAUTH,
                undefined,
                'OAuth Error',
                HttpStatusCodes.UNAUTHORIZED
            )

        if (!payload.email_verified)
            throw new AuthError(
                'Email not verified by Google',
                ErrorCodes.AUTH_OAUTH,
                undefined,
                'OAuth Error',
                HttpStatusCodes.UNAUTHORIZED
            )

        return {
            googleId: payload.sub,
            email: payload.email,
            firstName: payload.given_name ?? '',
            lastName: payload.family_name ?? '',
            picture: payload.picture ?? null
        }
    } catch (error) {
        if (error instanceof AuthError) throw error

        logger.error(`[GoogleOAuth] Profile fetch failed: ${error}`)
        throw new AuthError(
            'Failed to retrieve Google profile',
            ErrorCodes.AUTH_OAUTH,
            undefined,
            'OAuth Error',
            HttpStatusCodes.UNAUTHORIZED
        )
    }
}

const slugifyUsername = (raw: string): string =>
    raw
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 20)

const generateUniqueUsername = async (
    profile: GoogleProfile
): Promise<string> => {
    const baseName = profile.firstName && profile.lastName
        ? `${profile.firstName}-${profile.lastName}`
        : profile.email.split('@')[0]

    const slug = slugifyUsername(baseName)
    const base = slug || 'user'

    const existing =
        await authModel.getUserByUsername(base)
    if (!existing) return base

    const maxAttempts = 10
    for (let i = 1; i <= maxAttempts; i++) {
        const candidate = `${base}-${crypto
            .randomBytes(3)
            .toString('hex')}`
        const taken =
            await authModel.getUserByUsername(candidate)
        if (!taken) return candidate
    }

    throw new AuthError(
        'Failed to create user account',
        ErrorCodes.AUTH_OAUTH,
        undefined,
        'OAuth Error',
        HttpStatusCodes.INTERNAL_SERVER_ERROR
    )
}

const createGoogleUser = async (
    profile: GoogleProfile
): Promise<ServerUserType> => {
    const username =
        await generateUniqueUsername(profile)

    const randomPassword = crypto
        .randomBytes(32)
        .toString('hex')

    return authModel.createGoogleUser({
        firstName: profile.firstName || 'Google',
        lastName: profile.lastName || 'User',
        username,
        email: profile.email,
        password: await hashPassword(randomPassword),
        googleId: profile.googleId,
        picture: profile.picture
    })
}

// Same row as the guest, so the check-ins carry over. Null when the row is
// gone or was converted meanwhile (P2025), or when the email, Google id or
// username was taken meanwhile (P2002). The caller runs the lookups again,
// which finds the account a parallel callback just made, or creates one
const convertGuestToGoogleUser = async (
    guestId: string,
    profile: GoogleProfile
): Promise<ServerUserType | null> => {
    const username =
        await generateUniqueUsername(profile)

    const randomPassword = crypto
        .randomBytes(32)
        .toString('hex')

    try {
        return await authModel.convertGuest(guestId, {
            firstName: profile.firstName || 'Google',
            lastName: profile.lastName || 'User',
            username,
            email: profile.email,
            password: await hashPassword(randomPassword),
            googleId: profile.googleId,
            emailVerifiedAt: new Date(),
            picture: profile.picture
        })
    } catch (error: unknown) {
        if (
            error instanceof Prisma.PrismaClientKnownRequestError
            && [
                PRISMA_RECORD_NOT_FOUND,
                PRISMA_UNIQUE_VIOLATION
            ].includes(error.code)
        )
            return null

        throw error
    }
}

const createUnusablePasswordHash = (): Promise<string> =>
    hashPassword(crypto.randomBytes(32).toString('hex'))

// A failed email never blocks the sign-in: the reset flow stays available
const sendSetPasswordEmail = async (user: ServerUserType): Promise<void> => {
    const lang = user.profile?.language
    const messages = getMessages(lang).emails.setPassword
    const url = `${googleOAuthConfig.clientUrl}/forgot-password`

    try {
        await sendEmail(
            user.email,
            messages.subject,
            t(messages.body, { url }),
            setPasswordTemplate(url, lang)
        )
    } catch (error: unknown) {
        logger.error('Set-password email failed', {
            error: toLoggableError(error)
        })
    }
}

// An existing Google or email account wins over the guest: the visitor
// signs in to it and the guest row is left to the purge
export const findOrCreateUser = async (
    profile: GoogleProfile,
    guestId?: string
): Promise<ServerUserType> => {
    const existingByGoogleId =
        await authModel.getUserByGoogleIdAnyStatus(profile.googleId)
    if (existingByGoogleId) {
        await restoreIfPendingDeletion(existingByGoogleId)

        return existingByGoogleId
    }

    const existingByEmail =
        await authModel.getUserByEmailAnyStatus(profile.email)
    if (existingByEmail) {
        await restoreIfPendingDeletion(existingByEmail)

        const isClaimed = !existingByEmail.emailVerifiedAt
            && await authModel.claimUnverifiedAccount(
                existingByEmail.id,
                await createUnusablePasswordHash()
            )

        const linkedUser = await authModel.linkGoogleAccount(
            existingByEmail.id,
            profile.googleId,
            profile.picture
        )

        if (isClaimed) await sendSetPasswordEmail(existingByEmail)

        return linkedUser
    }

    if (!guestId) return createGoogleUser(profile)

    const convertedGuest =
        await convertGuestToGoogleUser(guestId, profile)

    // No guest id on the retry, so it cannot loop
    return convertedGuest ?? findOrCreateUser(profile)
}

export const handleCallback = async (
    code: string,
    ip?: string,
    guestId?: string
): Promise<ServerUserType> => {
    const tokens =
        await exchangeCodeForTokens(code)

    if (!tokens.id_token)
        throw new AuthError(
            'Failed to authenticate with Google',
            ErrorCodes.AUTH_OAUTH,
            undefined,
            'OAuth Error',
            HttpStatusCodes.UNAUTHORIZED
        )

    const profile =
        await fetchGoogleProfile(tokens.id_token)

    const user = await findOrCreateUser(profile, guestId)

    const userProfile =
        await profileModel.getProfileByUserId(user.id)

    await applyDetectedTimezone(
        user.id,
        userProfile?.timezone,
        ip
    )

    return user
}
