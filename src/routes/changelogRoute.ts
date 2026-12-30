import { Router } from 'express'

import {
    getUnseenChangelog,
    markChangelogSeen
} from '../controllers/changelogController'
import {
    isAuthenticatedOrGuest,
    isAuthenticatedOrGuestBeforeTerms
} from '../middlewares/isAuthenticated'

const router = Router()

/**
 * @swagger
 * /changelog/unseen:
 *   get:
 *     summary: What's new entries the user has not closed yet
 *     description: Entries newer than the last one the user closed, published after the account was made, and no newer than `clientVersion` (so an entry for a client not live yet is never shown). Newest first, at most 5. Each item comes in Hebrew and English.
 *     tags: [Changelog]
 *     parameters:
 *       - in: query
 *         name: clientVersion
 *         required: true
 *         schema:
 *           type: string
 *           example: 1.47.0
 *         description: The client build version (major.minor.patch, each part 0-999)
 *     responses:
 *       200:
 *         description: Unseen entries, possibly empty
 *       400:
 *         description: Missing or invalid clientVersion
 *       401:
 *         description: Not authenticated
 */
router.route('/unseen').get(
    isAuthenticatedOrGuest,
    getUnseenChangelog
)

/**
 * @swagger
 * /changelog/seen:
 *   post:
 *     summary: Mark what's new entries up to a version as seen
 *     description: Called when the user closes the popup, with the newest version it showed. Only moves forward; repeats and older versions do nothing.
 *     tags: [Changelog]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [version]
 *             properties:
 *               version:
 *                 type: string
 *                 example: 1.47.0
 *     responses:
 *       204:
 *         description: Recorded
 *       400:
 *         description: Invalid version
 *       401:
 *         description: Not authenticated
 */
router.route('/seen').post(
    isAuthenticatedOrGuestBeforeTerms,
    markChangelogSeen
)

export default router
