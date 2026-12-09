import { Router } from 'express'

import { getAiModel } from '../controllers/aiModelController'
import { aiModelRateLimiter } from '../middlewares/rateLimiting'

const router = Router()

/**
 * @swagger
 * /ai/model:
 *   get:
 *     summary: The AI models running now, for check-in insights and chat
 *     description: Public, no auth for now (to be locked to the admin dashboard). Names only, no keys. Always 200; chat is reported as `ok`, `disabled` (not configured) or `unavailable` (service did not answer in 3 seconds).
 *     tags: [AI]
 *     responses:
 *       200:
 *         description: The model chain for check-in and the chat service's models
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 checkIn:
 *                   type: object
 *                   properties:
 *                     chain:
 *                       type: array
 *                       description: Primary first, then fallbacks, in the order they are tried
 *                       items:
 *                         type: object
 *                         properties:
 *                           provider:
 *                             type: string
 *                           model:
 *                             type: string
 *                 chat:
 *                   type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       enum: [ok, disabled, unavailable]
 *                     primary:
 *                       type: object
 *                       description: Only when status is ok
 *                     fallback:
 *                       type: object
 *                       nullable: true
 *                       description: Only when status is ok
 *       429:
 *         description: Too many requests
 */
router.get('/model', aiModelRateLimiter, getAiModel)

export default router
