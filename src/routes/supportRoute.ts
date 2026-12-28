import { Router } from 'express'

import {
    contactSupport,
    getSupportTicketById,
    getSupportTickets,
    getTicketForReader,
    getTicketsForReader,
    reportProblem
} from '../controllers/supportController'
import {
    csrfMiddleware,
    extractCsrfToken
} from '../middlewares/csrf'
import { isAdmin } from '../middlewares/isAdmin'
import { isAuthenticated } from '../middlewares/isAuthenticated'
import { optionalAuthentication } from '../middlewares/optionalAuthentication'
import {
    supportRateLimiter,
    supportReaderFailedAuthLimiter,
    supportReaderRateLimiter
} from '../middlewares/rateLimiting'
import { supportReaderAuth } from '../middlewares/supportReaderAuth'
import { supportReportUpload } from '../middlewares/supportReportUpload'

const router = Router()

/**
 * @swagger
 * /support/contact:
 *   post:
 *     summary: Send a message to the support team
 *     description: >
 *       Public endpoint - no authentication or CSRF token required.
 *       If a valid accessToken cookie is present, the signed-in user's
 *       account email is used as the sender and `email` is ignored.
 *       Rate limited to 5 requests per 15 minutes per IP.
 *     tags: [Support]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [topic, message]
 *             properties:
 *               topic:
 *                 type: string
 *                 enum: [account, billing, technical, privacy, careTeam, feedback, other]
 *               message:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 2000
 *               email:
 *                 type: string
 *                 format: email
 *                 description: Required when the user is not signed in
 *     responses:
 *       200:
 *         description: Support message sent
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
 *       429:
 *         description: Too many support messages from this IP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Email delivery failed
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/contact').post(
    supportRateLimiter,
    optionalAuthentication,
    contactSupport
)

/**
 * @swagger
 * /support/report:
 *   post:
 *     summary: Report a problem with a screenshot and diagnostics
 *     description: >
 *       Signed-in users only, with a CSRF token. Multipart form data. The
 *       message, the optional screenshot and the scrubbed diagnostics are
 *       stored as a technical support ticket and emailed to support. The
 *       screenshot is deleted after 90 days; the ticket stays until the
 *       normal ticket retention. The `Idempotency-Key` header is required:
 *       a repeat with the same key returns the first ticket and sends no
 *       second email, and the same key with another file is a conflict.
 *       The screenshot type is read from its bytes, not from the client.
 *       Rate limited like `/support/contact`.
 *     tags: [Support]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: true
 *         schema:
 *           type: string
 *           maxLength: 64
 *           pattern: '^[A-Za-z0-9_-]+$'
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required: [message]
 *             properties:
 *               message:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 2000
 *               pagePath:
 *                 type: string
 *                 maxLength: 200
 *                 description: Starts with /
 *               viewport:
 *                 type: string
 *                 maxLength: 20
 *               locale:
 *                 type: string
 *                 maxLength: 20
 *               diagnostics:
 *                 type: string
 *                 description: >
 *                   A JSON object as text, at most 32 KB, 50 entries and
 *                   300 characters per string. Emails, tokens and numbers
 *                   of 9 or more digits are replaced before it is stored.
 *               screenshot:
 *                 type: string
 *                 format: binary
 *                 description: One JPEG, PNG or WebP image, at most 2 MB
 *     responses:
 *       200:
 *         description: Report sent
 *       400:
 *         description: Validation error, a file that is not a JPEG, PNG or WebP image, or a missing Idempotency-Key
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not signed in, or the CSRF token is missing or invalid
 *       409:
 *         description: The Idempotency-Key was used for a different request
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       413:
 *         description: The screenshot is over 2 MB or the diagnostics over 32 KB
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many support messages from this IP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       500:
 *         description: Email delivery failed, the ticket is kept
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/report').post(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    supportRateLimiter,
    supportReportUpload,
    reportProblem
)

/**
 * @swagger
 * /support/tickets:
 *   get:
 *     summary: List stored support tickets (admin)
 *     description: >
 *       Admin only (role ADMIN). Newest first, cursor paginated.
 *       Tickets hold personal data (sender email, message).
 *     tags: [Support]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [NEW, ANSWERED, CLOSED]
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *         description: The `nextCursor` of the previous page
 *     responses:
 *       200:
 *         description: A page of tickets and the cursor of the next page (null on the last)
 *       400:
 *         description: Invalid query
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 *       404:
 *         description: Unknown cursor
 */
router.route('/tickets').get(
    isAuthenticated,
    isAdmin,
    getSupportTickets
)

/**
 * @swagger
 * /support/tickets/{ticketId}:
 *   get:
 *     summary: Get one support ticket with its replies (admin)
 *     tags: [Support]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: The ticket and its replies, oldest reply first
 *       401:
 *         description: Not authenticated
 *       403:
 *         description: Not an admin
 *       404:
 *         description: Ticket not found
 */
router.route('/tickets/:ticketId').get(
    isAuthenticated,
    isAdmin,
    getSupportTicketById
)

/**
 * @swagger
 * /support/claude/tickets:
 *   get:
 *     summary: List support tickets for the Claude reader
 *     description: >
 *       Server-to-server. Requires `Authorization Bearer` with
 *       SUPPORT_READER_SECRET (min 16 chars), accepted on this route only.
 *       Returns id, topic, createdAt, status, a short excerpt and a masked
 *       sender email. No user id. Valid reads are limited to 30 per 15
 *       minutes in total; failed (401) attempts are limited to 10 per 15
 *       minutes per IP; requests with a valid secret are never counted.
 *     tags: [Support]
 *     parameters:
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *           enum: [NEW, ANSWERED, CLOSED]
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: A page of ticket summaries and the next cursor
 *       400:
 *         description: Invalid query
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Missing or wrong secret
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many valid reads, or too many failed attempts from this IP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/claude/tickets').get(
    supportReaderFailedAuthLimiter,
    supportReaderAuth,
    supportReaderRateLimiter,
    getTicketsForReader
)

/**
 * @swagger
 * /support/claude/tickets/{ticketId}:
 *   get:
 *     summary: Get one support ticket for the Claude reader
 *     description: >
 *       Server-to-server. Requires `Authorization Bearer` with
 *       SUPPORT_READER_SECRET (min 16 chars), accepted on this route only.
 *       Returns id, topic, createdAt, status, the full message and a masked
 *       sender email. Emails, phones and long numbers in the message are
 *       replaced, and links are cut to domain and the first path segment when it reads as a page name. No
 *       replies, no user id. Rate limited like the list.
 *     tags: [Support]
 *     parameters:
 *       - in: path
 *         name: ticketId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: The redacted ticket
 *       401:
 *         description: Missing or wrong secret
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       404:
 *         description: Ticket not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many reads from this IP
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.route('/claude/tickets/:ticketId').get(
    supportReaderFailedAuthLimiter,
    supportReaderAuth,
    supportReaderRateLimiter,
    getTicketForReader
)

export default router
