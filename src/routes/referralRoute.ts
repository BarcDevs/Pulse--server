import { Router } from 'express'

import {
    captureReferral,
    getReferralStats
} from '../controllers/referralController'
import { isAdmin } from '../middlewares/isAdmin'
import { isAuthenticated } from '../middlewares/isAuthenticated'
import { referralCaptureRateLimiter } from '../middlewares/rateLimiting'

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
router.route('/stats').get(
    isAuthenticated,
    isAdmin,
    getReferralStats
)

export default router
