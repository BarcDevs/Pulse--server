import { Router } from 'express'

import {
    captureReferral,
    getReferralFunnel,
    getReferralStats,
    getStartFunnel,
    recordReferralEvent
} from '../controllers/referralController'
import { isAdmin } from '../middlewares/isAdmin'
import {
    isAuthenticated,
    isAuthenticatedOrGuestBeforeTerms
} from '../middlewares/isAuthenticated'
import {
    referralCaptureRateLimiter,
    referralEventRateLimiter
} from '../middlewares/rateLimiting'

const router = Router()

/**
 * @swagger
 * /referral:
 *   post:
 *     summary: Remember where a visitor came from
 *     description: Public, no CSRF (the visitor has no session yet). Sets an httpOnly `referral_source` cookie from the `ref`, `utm_source` and `utm_campaign` query params of a shared link. The first user created afterwards (guest or signup) is stored with them in `UserReferral`.
 *     tags: [Referral]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: At least one of the three is required
 *             properties:
 *               source:
 *                 type: string
 *                 description: The `ref` query param (1-60 chars of a-z 0-9 _ . -, lowercased)
 *               utmSource:
 *                 type: string
 *                 description: The `utm_source` query param, same format
 *               utmCampaign:
 *                 type: string
 *                 description: The `utm_campaign` query param, same format
 *     responses:
 *       204:
 *         description: Cookie set
 *       400:
 *         description: Invalid value, or none given
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/').post(
    referralCaptureRateLimiter,
    captureReferral
)

/**
 * @swagger
 * /referral/stats:
 *   get:
 *     summary: Users per referral source (admin)
 *     description: Admin only (role ADMIN). One row per distinct `source`, `utmSource` and `utmCampaign` combination (null when a link did not carry it), busiest first. Counts only, no user data.
 *     tags: [Referral]
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Only users referred at or after this time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *         description: Only users referred at or before this time (default now)
 *     responses:
 *       200:
 *         description: Stats per source
 *       400:
 *         description: Invalid date, or `from` after `to`
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 */
/**
 * @swagger
 * /referral/events:
 *   post:
 *     summary: Report a funnel step of the logged-in user
 *     description: Stores the first time the user reached `saveDialog` (guest save dialog shown) or `dashboard` (registered user opened the dashboard), on their `UserReferral` row. A user with no referral is ignored. Repeats do nothing. The `/start` steps (`formShown`, `sliderMoved`, `submitted`, `submitFailed`) are stored as anonymous rows with no user id, for every visitor, one row per call.
 *     tags: [Referral]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [type]
 *             properties:
 *               type:
 *                 type: string
 *                 enum: [saveDialog, dashboard, formShown, sliderMoved, submitted, submitFailed]
 *     responses:
 *       204:
 *         description: Recorded or ignored
 *       400:
 *         description: Unknown type
 *       401:
 *         description: Not authenticated
 */
router.route('/events').post(
    isAuthenticatedOrGuestBeforeTerms,
    referralEventRateLimiter,
    recordReferralEvent
)

/**
 * @swagger
 * /referral/start-funnel:
 *   get:
 *     summary: Anonymous `/start` page steps (admin)
 *     description: Admin only (role ADMIN). Totals of `formShown`, `sliderMoved`, `submitted` and `submitFailed`. Events from sources containing "test" or "check" are left out.
 *     tags: [Referral]
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: Totals per step
 *       400:
 *         description: Invalid date, or `from` after `to`
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 */
router.route('/start-funnel').get(
    isAuthenticated,
    isAdmin,
    getStartFunnel
)

router.route('/stats').get(
    isAuthenticated,
    isAdmin,
    getReferralStats
)

/**
 * @swagger
 * /referral/funnel:
 *   get:
 *     summary: Referral funnel per source (admin)
 *     description: Admin only (role ADMIN). Per source, how many reached each step (link visited, guest session, first check-in, save dialog, signed up, dashboard), D1/D7 return, signup split and time to signup, plus one row per referral under a shortened id. Sources containing "test" or "check" are left out. Counts only, no emails.
 *     tags: [Referral]
 *     parameters:
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *     responses:
 *       200:
 *         description: Funnel per source
 *       400:
 *         description: Invalid date, or `from` after `to`
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 */
router.route('/funnel').get(
    isAuthenticated,
    isAdmin,
    getReferralFunnel
)

export default router
