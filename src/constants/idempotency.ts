import { dayInMs } from './time'

// Matches the chat service: keys are remembered for one day
export const IDEMPOTENCY_KEY_TTL_MS = dayInMs

export const ANONYMOUS_SCOPE = 'anonymous'

export const idempotentOperations = {
    createPost: 'create-post',
    createReply: 'create-reply',
    createGoal: 'create-goal',
    createMilestone: 'create-milestone',
    contactSupport: 'contact-support',
    reportProblem: 'report-problem'
} as const

export type IdempotentOperation =
    typeof idempotentOperations[keyof typeof idempotentOperations]
