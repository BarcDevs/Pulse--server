import bcrypt from 'bcrypt'
import Csrf from 'csrf'
import type { NextFunction, Request } from 'express'

import {
    GoalStatus,
    MilestoneStatus
} from '../../../prisma/generated/prisma/enums'
import { createToken } from '../../lib/authCrypto'
import type { PostType } from '../../types/data/PostType'
import type {
    MilestoneType,
    RecoveryGoalType
} from '../../types/data/RecoveryGoalType'
import type { ReplyType } from '../../types/data/ReplyType'
import type { TagType } from '../../types/data/TagType'
import type { ServerUserType } from '../../types/data/UserType'

// ==================== TEST TYPES ====================
export type MockRequest = {
    body?: Record<string, unknown>
    cookies?: Record<string, string>
    params?: Record<string, string>
    query?: Record<string, string>
    userId?: string
    isGuest?: boolean
    csrfToken?: string
    method?: string
    originalUrl?: string
    ip?: string
    header?: Request['header']
}

export type MockResponse = {
    status: jest.Mock
    json: jest.Mock
    clearCookie: jest.Mock
    cookie?: jest.Mock
    setHeader?: jest.Mock
    send?: jest.Mock
}

// ==================== CSRF HELPERS ====================
const csrfProtection = new Csrf()

export const generateCsrfTokenPair = (): {
    csrfSecret: string
    csrfToken: string
} => {
    const csrfSecret = csrfProtection.secretSync()
    const csrfToken = csrfProtection.create(csrfSecret)
    return { csrfSecret, csrfToken }
}

// ==================== MOCK DATA FACTORIES ====================
// Hashed once: createMockUser is sync and called in hundreds of tests
const MOCK_PASSWORD_HASH = bcrypt.hashSync('Password123!', 12)

export const createMockUser = (
    overrides?: Partial<ServerUserType>
): ServerUserType => ({
    id: 'test-user-id-123',
    firstName: 'Test',
    lastName: 'User',
    username: 'testuser',
    email: 'test@test.com',
    role: 'USER',
    password: MOCK_PASSWORD_HASH,
    resetPasswordOTP: undefined,
    resetPasswordExpiration: undefined,
    resetPasswordAttempts: 0,
    passwordUpdatedAt: new Date(),
    createdAt: new Date(),
    active: true,
    isGuest: false,
    deletedAt: undefined,
    confirmEmailOTP: undefined,
    confirmEmailExpiration: undefined,
    confirmEmailAttempts: 0,
    emailChangeAttempts: 0,
    deleteAccountAttempts: 0,
    ...overrides
})

export const createMockPost = (
    overrides?: Partial<PostType>
): PostType => ({
    id: 'test-post-id-123',
    title: 'Test Post Title',
    body: 'Test post body content',
    category: 'general',
    authorId: 'test-user-id-123',
    author: {
        id: 'test-user-id-123',
        image: null,
        user: {
            id: 'test-user-id-123',
            username: 'testuser',
            firstName: 'Test',
            lastName: 'User'
        }
    },
    views: 0,
    shareCount: 0,
    createdAt: new Date(),
    updatedAt: undefined,
    tags: [],
    replies: [],
    replyCount: 0,
    _count: { replies: 0, likes: 0 },
    ...overrides
})

export const createMockReply = (
    overrides?: Partial<ReplyType>
): ReplyType => ({
    id: 'test-reply-id-123',
    body: 'Test reply content',
    authorId: 'test-user-id-123',
    postId: 'test-post-id-123',
    author: {
        id: 'test-user-id-123',
        firstName: 'Test',
        lastName: 'User',
        username: 'testuser',
        email: 'test@test.com',
        role: 'USER'
    },
    createdAt: new Date(),
    updatedAt: undefined,
    _count: { likes: 0 },
    ...overrides
})

export const createMockRecoveryGoal = (
    overrides?: Partial<RecoveryGoalType>
): RecoveryGoalType => ({
    id: 'test-goal-id-123',
    profileId: 'test-profile-id-123',
    title: 'Build a consistent sleep schedule',
    description: 'Establish a regular sleep routine',
    category: 'LIFESTYLE',
    isPrimary: false,
    status: GoalStatus.ACTIVE,
    targetDate: null,
    pausedAt: null,
    completedAt: null,
    abandonedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
})

export const createMockMilestone = (
    overrides?: Partial<MilestoneType>
): MilestoneType => ({
    id: 'test-milestone-id-123',
    goalId: 'test-goal-id-123',
    title: 'No screens 1 hour before bed',
    description: null,
    status: MilestoneStatus.ACTIVE,
    order: 0,
    completedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
})

export const createMockTag = (
    overrides?: Partial<TagType>
): TagType => ({
    id: 'test-tag-id-123',
    label: { en: 'test-tag', he: 'תג בדיקה' },
    slug: 'test-tag',
    description: 'A test tag',
    createdAt: new Date(),
    ...overrides
})

export const createRawMockTag = (
    overrides?: Partial<{ id: string; name: string; nameHe: string; slug: string; description: string; createdAt: Date; needsTranslation: boolean }>
) => ({
    id: 'test-tag-id-123',
    name: 'test-tag',
    nameHe: 'תג בדיקה',
    slug: 'test-tag',
    description: 'A test tag',
    createdAt: new Date(),
    needsTranslation: false,
    ...overrides
})

// ==================== AUTH HELPERS ====================
export const createAuthToken = (
    user: ServerUserType
): string => createToken(user)

export const createAuthenticatedRequest = (
    user: ServerUserType
) => {
    const token = createToken(user)
    const { csrfSecret, csrfToken } =
        generateCsrfTokenPair()
    return {
        token,
        csrfSecret,
        csrfToken
    }
}

// Apply CSRF auth headers to a supertest request
export const withCsrfAuth = (
    request: any,
    token: string,
    csrfSecret: string,
    csrfToken: string
) => request
    .set('Cookie', [
        `accessToken=${token}`,
        `_csrf=${csrfSecret}`
    ])
    .set('x-csrf-token', csrfToken)

// Apply only bearer token (no CSRF for read requests)
export const withBearerAuth = (
    request: any,
    token: string
) => request.set('Cookie', [`accessToken=${token}`])

// ==================== EXPRESS MOCK HELPERS ====================
export const createMockRequest = (
    overrides?: Partial<MockRequest>
): MockRequest => ({
    cookies: {},
    body: {},
    params: {},
    query: {},
    header: jest.fn() as never,
    ...overrides
})

export const createMockResponse = (): MockResponse => {
    const res: Partial<MockResponse> = {}
    res.status = jest.fn().mockReturnValue(res)
    res.json = jest.fn().mockReturnValue(res)
    res.clearCookie = jest.fn().mockReturnThis()
    res.cookie = jest.fn().mockReturnThis()
    res.setHeader = jest.fn().mockReturnThis()
    res.send = jest.fn().mockReturnThis()
    return res as MockResponse
}

export const createMockNext = (): NextFunction =>
    jest.fn() as unknown as NextFunction
