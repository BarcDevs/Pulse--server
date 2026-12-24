import { Router } from 'express'

import {
    continueChatConversation,
    deleteChatConversation,
    getChatConversations,
    getChatMessages,
    getGuardrailStatsForReader,
    renameChatConversation,
    sendChatMessage
} from '../controllers/chatController'
import {
    csrfMiddleware,
    extractCsrfToken
} from '../middlewares/csrf'
import { isAuthenticated } from '../middlewares/isAuthenticated'
import {
    chatMessageRateLimiter,
    supportReaderFailedAuthLimiter,
    supportReaderRateLimiter
} from '../middlewares/rateLimiting'
import { supportReaderAuth } from '../middlewares/supportReaderAuth'

const router = Router()

/**
 * @swagger
 * /chat/messages:
 *   post:
 *     summary: Send a message to the chat assistant
 *     description: >
 *       Returns 202 at once; the reply arrives as events on the user's
 *       chat WebSocket. Registered users only (guests get 403).
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [content, locale]
 *             properties:
 *               conversationId:
 *                 type: string
 *                 format: uuid
 *                 nullable: true
 *               content:
 *                 type: string
 *                 maxLength: 2000
 *               locale:
 *                 type: string
 *                 enum: [he, en]
 *     responses:
 *       202:
 *         description: Message accepted
 *       400:
 *         description: Validation error
 *       429:
 *         description: Too many messages
 *       502:
 *         description: Chat service misconfigured or answered wrongly
 *       503:
 *         description: Chat is off or down
 */
router.route('/messages').post(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    chatMessageRateLimiter,
    sendChatMessage
)

/**
 * @swagger
 * /chat/conversations:
 *   get:
 *     summary: List the user's conversations, newest first
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *     responses:
 *       200:
 *         description: A page of conversations and the next cursor
 */
router.route('/conversations').get(
    isAuthenticated,
    getChatConversations
)

/**
 * @swagger
 * /chat/conversations/{conversationId}/messages:
 *   get:
 *     summary: List the messages of one conversation
 *     description: >
 *       Also the way to recover state after a missed WebSocket event.
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *       - in: query
 *         name: cursor
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *     responses:
 *       200:
 *         description: A page of messages and the next cursor
 *       404:
 *         description: Conversation not found
 */
router.route('/conversations/:conversationId/messages').get(
    isAuthenticated,
    getChatMessages
)

/**
 * @swagger
 * /chat/conversations/{conversationId}/continue:
 *   post:
 *     summary: Continue a conversation in another language
 *     description: Creates a new conversation whose first message is a summary of this one. Shares the message rate limit.
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [locale]
 *             properties:
 *               locale:
 *                 type: string
 *                 enum: [he, en]
 *     responses:
 *       201:
 *         description: The new conversation
 *       404:
 *         description: Conversation not found
 *       429:
 *         description: Too many messages
 *       502:
 *         description: No summary could be made, nothing was created
 */
router.route('/conversations/:conversationId/continue').post(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    chatMessageRateLimiter,
    continueChatConversation
)

/**
 * @swagger
 * /chat/conversations/{conversationId}:
 *   patch:
 *     summary: Rename a conversation
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title]
 *             properties:
 *               title:
 *                 type: string
 *                 maxLength: 60
 *     responses:
 *       200:
 *         description: Conversation renamed
 *       404:
 *         description: Conversation not found
 */
router.route('/conversations/:conversationId').patch(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    renameChatConversation
)

/**
 * @swagger
 * /chat/conversations/{conversationId}:
 *   delete:
 *     summary: Delete a conversation and its messages
 *     tags: [Chat]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     parameters:
 *       - in: path
 *         name: conversationId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Conversation deleted
 *       404:
 *         description: Conversation not found
 */
router.route('/conversations/:conversationId').delete(
    isAuthenticated,
    extractCsrfToken,
    csrfMiddleware,
    deleteChatConversation
)

/**
 * @swagger
 * /chat/claude/guardrail-stats:
 *   get:
 *     summary: Count the chat guardrail results for the Claude reader
 *     description: >
 *       Server-to-server. Requires `Authorization Bearer` with
 *       SUPPORT_READER_SECRET, the same credential and rate limits as
 *       /support/claude/tickets. Returns anonymous counts: checks that passed
 *       and failed, and the rules that matched. No user, conversation or text.
 *     tags: [Chat]
 *     parameters:
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 365
 *           default: 7
 *     responses:
 *       200:
 *         description: Counts of the last days, today included
 *       400:
 *         description: Invalid query
 *       401:
 *         description: Missing or wrong secret
 *       429:
 *         description: Too many valid reads, or too many failed attempts from this IP
 *       502:
 *         description: The chat service failed
 *       503:
 *         description: Chat is off or unreachable
 */
router.route('/claude/guardrail-stats').get(
    supportReaderFailedAuthLimiter,
    supportReaderAuth,
    supportReaderRateLimiter,
    getGuardrailStatsForReader
)

export default router
