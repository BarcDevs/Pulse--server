import type {
    NextFunction,
    Request,
    Response
} from 'express'

import { GUEST_FORBIDDEN_MESSAGE } from '../constants/auth/authRules'
import { errorFactory } from '../errors/factory/ErrorFactory'
import { getSession } from '../services/authService'

// Looking around is open to everyone; anything else changes something
const READ_METHODS = ['GET', 'HEAD', 'OPTIONS']

type AccessRules = {
    allowGuest: boolean
    requireTerms: boolean
}

const authenticate = ({ allowGuest, requireTerms }: AccessRules) => async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    const session = await getSession(
        req.cookies.accessToken
    )

    if (!session) {
        res.clearCookie('accessToken')

        throw errorFactory.auth.unauthorized()
    }

    if (session.isGuest && !allowGuest)
        throw errorFactory.auth.forbidden(
            GUEST_FORBIDDEN_MESSAGE
        )

    // Guests are never asked to accept; accounts can look but not act until
    // they do
    if (
        requireTerms
        && !session.isGuest
        && !session.hasAcceptedTerms
        && !READ_METHODS.includes(req.method)
    )
        throw errorFactory.auth.termsRequired()

    req.userId = session.userId
    req.isGuest = session.isGuest
    // Reads stay open before accepting, but nothing of theirs goes to an AI
    req.awaitsTerms = !session.isGuest && !session.hasAcceptedTerms

    next()
}

// Guests are rejected by default; only the routes a guest may use opt in.
// Terms are required by default too
export const isAuthenticated = authenticate({
    allowGuest: false,
    requireTerms: true
})
export const isAuthenticatedOrGuest = authenticate({
    allowGuest: true,
    requireTerms: true
})

// Only for writes that must work before accepting: accepting, deleting the
// account, and what the app sends on its own while the user just looks around
export const isAuthenticatedBeforeTerms = authenticate({
    allowGuest: false,
    requireTerms: false
})
export const isAuthenticatedOrGuestBeforeTerms = authenticate({
    allowGuest: true,
    requireTerms: false
})
