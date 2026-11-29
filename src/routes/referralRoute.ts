import { Router } from 'express'

import { captureReferral } from '../controllers/referralController'
import { referralCaptureRateLimiter } from '../middlewares/rateLimiting'

const router = Router()

/**
 * @swagger
 * /referral:
 *   post:
 *     summary: Remember where a visitor came from
 *     description: Public, no CSRF (the visitor has no session yet). Sets an httpOnly `referral_source` cookie from the `ref` query param of a shared link. The first user created afterwards (guest or signup) is stored with it in `UserReferral`.
 *     tags: [Referral]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [source]
 *             properties:
 *               source:
 *                 type: string
 *                 description: The `ref` query param (1-40 chars of a-z 0-9 _ -, lowercased)
 *     responses:
 *       204:
 *         description: Cookie set
 *       400:
 *         description: Invalid source
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/').post(
    referralCaptureRateLimiter,
    captureReferral
)

export default router
