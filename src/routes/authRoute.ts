import { Router } from 'express'

import {
    acceptTerms,
    changeEmail,
    confirmEmail,
    confirmEmailChange,
    createGuest,
    forgotPassword,
    getCsrfToken,
    googleCallback,
    googleSignIn,
    login,
    logout,
    me,
    resetPassword,
    signup,
    unsubscribeReminders,
    upgradeGuest,
    verifyResetCode
} from '../controllers/authController'
import {
    csrfMiddleware,
    extractCsrfToken
} from '../middlewares/csrf'
import {
    isAuthenticated,
    isAuthenticatedOrGuest
} from '../middlewares/isAuthenticated'
import {
    changeEmailRateLimiter,
    confirmEmailChangeRateLimiter,
    confirmEmailRateLimiter,
    forgotPasswordRateLimiter,
    guestRateLimiter,
    loginRateLimiter,
    resetPasswordRateLimiter,
    signupRateLimiter,
    verifyResetCodeRateLimiter
} from '../middlewares/rateLimiting'
import { requireGuestHeader } from '../middlewares/requireGuestHeader'

const router = Router()

/**
 * @swagger
 * /auth/login:
 *   post:
 *     summary: Login with email and password
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 minLength: 8
 *               remember:
 *                 type: boolean
 *                 description: Extend session cookie lifetime
 *     responses:
 *       200:
 *         description: Login successful. Sets accessToken and _csrf cookies.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     token:
 *                       type: string
 *                     _csrf:
 *                       type: string
 *                       description: CSRF token to include as x-csrf-token header on subsequent mutation requests
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/login').post(
    loginRateLimiter,
    login
)

/**
 * @swagger
 * /auth/signup:
 *   post:
 *     summary: Register a new user account
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [firstName, lastName, email, password]
 *             properties:
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               username:
 *                 type: string
 *                 description: Optional - auto-generated if omitted
 *               email:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 minLength: 8
 *     responses:
 *       201:
 *         description: User created successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       400:
 *         description: Validation error or email already in use
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/signup').post(
    signupRateLimiter,
    signup
)

/**
 * @swagger
 * /auth/google:
 *   get:
 *     summary: Initiate Google OAuth sign-in flow
 *     description: Generates a state parameter, stores it in an httpOnly cookie, and redirects the user to Google's authorization page.
 *     tags: [Auth]
 *     responses:
 *       302:
 *         description: Redirects to Google OAuth consent screen
 */
router.route('/google').get(googleSignIn)

/**
 * @swagger
 * /auth/google/callback:
 *   get:
 *     summary: Handle Google OAuth callback
 *     description: Validates the state parameter, exchanges the authorization code for tokens, finds or creates the user, sets auth cookies, and redirects to the client application. With a valid guest accessToken cookie, a new Google identity converts the guest row instead of creating a user; an existing Google or verified-email account is signed in to instead.
 *     tags: [Auth]
 *     parameters:
 *       - in: query
 *         name: code
 *         required: true
 *         schema:
 *           type: string
 *         description: Authorization code from Google
 *       - in: query
 *         name: state
 *         required: true
 *         schema:
 *           type: string
 *         description: State parameter for CSRF protection
 *     responses:
 *       302:
 *         description: Redirects to CLIENT_URL with accessToken and _csrf cookies set
 *       401:
 *         description: Invalid state, missing code, unverified email, or authentication failure
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/google/callback')
    .get(googleCallback)

/**
 * @swagger
 * /auth/confirm-email:
 *   post:
 *     summary: Verify OTP to confirm ownership of the email address
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, OTP]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               OTP:
 *                 type: integer
 *                 description: One-time password received via email
 *     responses:
 *       201:
 *         description: Email confirmed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       400:
 *         description: Invalid or expired OTP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/confirm-email')
    .post(
        confirmEmailRateLimiter,
        confirmEmail
    )

/**
 * @swagger
 * /auth/refresh:
 *   get:
 *     summary: Generate a new CSRF token
 *     description: Returns a fresh CSRF token and sets the _csrf cookie. Use the returned token as the x-csrf-token header on mutation requests.
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: CSRF token generated
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     _csrf:
 *                       type: string
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/refresh').get(
    isAuthenticatedOrGuest,
    getCsrfToken
)

/**
 * @swagger
 * /auth/logout:
 *   post:
 *     summary: Logout and clear authentication cookies
 *     description: Clears both the accessToken and _csrf cookies. Requires the x-csrf-token header, so another site can't log the user out.
 *     tags: [Auth]
 *     responses:
 *       200:
 *         description: Logged out successfully. Clears accessToken and _csrf cookies.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 */
router.route('/logout').post(
    extractCsrfToken,
    csrfMiddleware,
    logout
)

/**
 * @swagger
 * /auth/me:
 *   get:
 *     summary: Get the current authenticated user
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Current user info
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/me').get(
    isAuthenticatedOrGuest,
    me
)

/**
 * @swagger
 * /auth/accept-terms:
 *   post:
 *     summary: Record that the signed-in user accepted the terms and privacy policy
 *     description: For accounts with `needsTermsAcceptance` true (made before consent was recorded, or Google sign-ups that skipped the tick). Server time is stored. `acceptReminderEmails` is a separate opt-in. Guests get 403.
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [acceptTerms, termsVersion, privacyVersion]
 *             properties:
 *               acceptTerms:
 *                 type: boolean
 *                 enum: [true]
 *               termsVersion:
 *                 type: string
 *               privacyVersion:
 *                 type: string
 *               acceptReminderEmails:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Recorded; returns the user with needsTermsAcceptance false
 *       403:
 *         description: Guest session
 */
router.route('/accept-terms').post(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    acceptTerms
)

/**
 * @swagger
 * /auth/reminders/unsubscribe:
 *   post:
 *     summary: Unsubscribe from reminder emails with the token from the email link
 *     description: Public, no CSRF. The 64-character token is the proof. Idempotent. Takes effect at once.
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token:
 *                 type: string
 *     responses:
 *       200:
 *         description: Unsubscribed
 *       404:
 *         description: Unknown token
 */
router.route('/reminders/unsubscribe').post(
    unsubscribeReminders
)

/**
 * @swagger
 * /auth/guest:
 *   post:
 *     summary: Start an anonymous guest session
 *     description: Public, no CSRF. Needs a non-empty X-Requested-With header; a missing header is logged, and refused with 403 when REQUIRE_GUEST_HEADER is on. Creates a guest user (check-in and result only), sets the accessToken and _csrf cookies, and returns the user with a CSRF token. Idempotent per cookie. 409 when the cookie belongs to a real account.
 *     tags: [Auth]
 *     parameters:
 *       - in: header
 *         name: X-Requested-With
 *         required: true
 *         schema:
 *           type: string
 *         description: Any non-empty value. Required once REQUIRE_GUEST_HEADER is on; a missing header is only logged until then.
 *     responses:
 *       201:
 *         description: Guest created
 *       200:
 *         description: Existing guest session reused
 *       403:
 *         description: X-Requested-With header missing while REQUIRE_GUEST_HEADER is on
 *       409:
 *         description: Already signed in as a real account
 */
router.route('/guest').post(
    guestRateLimiter,
    requireGuestHeader,
    createGuest
)

/**
 * @swagger
 * /auth/guest/upgrade:
 *   post:
 *     summary: Turn the current guest into a real account
 *     description: Keeps the same user row so check-ins carry over. Re-issues the cookies and sends no email. firstName, lastName and username are optional.
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, password]
 *             properties:
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *               firstName:
 *                 type: string
 *               lastName:
 *                 type: string
 *               username:
 *                 type: string
 *     responses:
 *       200:
 *         description: Upgraded; user.isGuest is false
 *       403:
 *         description: Not a guest session
 *       409:
 *         description: Email or username taken
 */
router.route('/guest/upgrade').post(
    isAuthenticatedOrGuest,
    signupRateLimiter,
    extractCsrfToken,
    csrfMiddleware,
    upgradeGuest
)

/**
 * @swagger
 * /auth/forgot-password:
 *   post:
 *     summary: Request a password reset OTP via email
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 description: The account email address to send the OTP to
 *     responses:
 *       200:
 *         description: OTP sent to email
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Email not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
// OTP-based endpoints don't require CSRF - stateless validation via OTP
// POST (not GET/QUERY): sends an email + writes the DB, a side effect, so it must be non-idempotent-safe
router
    .route('/forgot-password')
    .post(
        forgotPasswordRateLimiter,
        forgotPassword
    )

/**
 * @swagger
 * /auth/verify-reset-code:
 *   post:
 *     summary: Check a password-reset OTP without consuming it
 *     description: Step 2 of the reset flow. A wrong code counts toward the same attempt limit as the reset; an unknown email gets the same error as a wrong code.
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, userOTP]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               userOTP:
 *                 type: integer
 *     responses:
 *       200:
 *         description: Code is valid
 *       400:
 *         description: Invalid or expired OTP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
// OTP-based endpoints don't require CSRF - stateless validation via OTP
router
    .route('/verify-reset-code')
    .post(
        verifyResetCodeRateLimiter,
        verifyResetCode
    )

/**
 * @swagger
 * /auth/reset-password:
 *   put:
 *     summary: Reset password using a verified OTP
 *     tags: [Auth]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, newPassword, userOTP]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               newPassword:
 *                 type: string
 *                 minLength: 8
 *               userOTP:
 *                 type: integer
 *                 description: OTP received via email
 *     responses:
 *       200:
 *         description: Password reset successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       400:
 *         description: Invalid or expired OTP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
// OTP-based endpoints don't require CSRF - stateless validation via OTP
router
    .route('/reset-password')
    .put(
        resetPasswordRateLimiter,
        resetPassword
    )

/**
 * @swagger
 * /auth/change-email:
 *   post:
 *     summary: Request an email address change
 *     description: Verifies the user's current password, then sends an OTP to the new email address.
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [newEmail, password]
 *             properties:
 *               newEmail:
 *                 type: string
 *                 format: email
 *               password:
 *                 type: string
 *                 description: Current account password for verification
 *     responses:
 *       200:
 *         description: OTP sent to the new email address
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Invalid password or not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       409:
 *         description: Email already in use
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/change-email')
    .post(
        isAuthenticated,
        extractCsrfToken,
        csrfMiddleware,
        changeEmailRateLimiter,
        changeEmail
    )

/**
 * @swagger
 * /auth/confirm-email-change:
 *   post:
 *     summary: Confirm the new email address with OTP
 *     description: Verifies the OTP sent to the new email and updates the account email address.
 *     tags: [Auth]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [OTP]
 *             properties:
 *               OTP:
 *                 type: integer
 *                 description: One-time password received at the new email address
 *     responses:
 *       200:
 *         description: Email updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *                   properties:
 *                     user:
 *                       $ref: '#/components/schemas/User'
 *       400:
 *         description: Invalid or expired OTP, or no pending email change
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/confirm-email-change')
    .post(
        isAuthenticated,
        extractCsrfToken,
        csrfMiddleware,
        confirmEmailChangeRateLimiter,
        confirmEmailChange
    )

export default router
