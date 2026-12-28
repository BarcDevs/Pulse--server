import { Router } from 'express'

import {
    deleteUser,
    requestDeleteAccountCode,
    updatePassword,
    updateUser
} from '../controllers/userController'
import {
    csrfMiddleware,
    extractCsrfToken
} from '../middlewares/csrf'
import {
    isAuthenticated,
    isAuthenticatedBeforeTerms
} from '../middlewares/isAuthenticated'
import {
    deleteAccountCodeRateLimiter,
    deleteAccountConfirmRateLimiter,
    passwordChangeRateLimiter
} from '../middlewares/rateLimiting'

const router = Router()

/**
 * @swagger
 * /users/me:
 *   patch:
 *     summary: Update user account information
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               firstName:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 100
 *               lastName:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 100
 *               username:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 30
 *               email:
 *                 type: string
 *                 format: email
 *     responses:
 *       200:
 *         description: User updated successfully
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
 *         description: Validation error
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
 *       409:
 *         description: Email or username already in use
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/me')
    .patch(
        isAuthenticated,
        extractCsrfToken,
        csrfMiddleware,
        updateUser
    )

/**
 * @swagger
 * /users/password:
 *   patch:
 *     summary: Update user password
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [currentPassword, newPassword]
 *             properties:
 *               currentPassword:
 *                 type: string
 *               newPassword:
 *                 type: string
 *                 minLength: 8
 *                 description: Must contain letters and numbers
 *     responses:
 *       200:
 *         description: Password updated successfully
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
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       401:
 *         description: Not authenticated or invalid current password
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router
    .route('/password')
    .patch(
        isAuthenticated,
        extractCsrfToken,
        csrfMiddleware,
        passwordChangeRateLimiter,
        updatePassword
    )

/**
 * @swagger
 * /users/me/delete-code:
 *   post:
 *     summary: Email a code that confirms account deletion
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     responses:
 *       200:
 *         description: Code sent to the account's email
 *       401:
 *         description: Not authenticated
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       429:
 *         description: Too many codes requested
 */
router
    .route('/me/delete-code')
    .post(
        isAuthenticatedBeforeTerms,
        extractCsrfToken,
        csrfMiddleware,
        deleteAccountCodeRateLimiter,
        requestDeleteAccountCode
    )

/**
 * @swagger
 * /users/me:
 *   delete:
 *     summary: Deactivate user account (confirmed with the emailed code)
 *     tags: [Users]
 *     security:
 *       - cookieAuth: []
 *         csrfToken: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [OTP]
 *             properties:
 *               OTP:
 *                 type: number
 *     responses:
 *       200:
 *         description: Account deactivated and scheduled for deletion in 30 days
 *       400:
 *         description: Missing, wrong or expired code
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
    .route('/me')
    .delete(
        isAuthenticatedBeforeTerms,
        extractCsrfToken,
        csrfMiddleware,
        deleteAccountConfirmRateLimiter,
        deleteUser
    )

export default router