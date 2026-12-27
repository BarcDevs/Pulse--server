import { dayInMs, minuteInMs } from '../time'

// The model that passed the held-out evaluation (stage 0b of the design)
export const riskFlagConfig = {
    modelId: 'gemini-3.1-flash-lite',
    batchSize: 20,
    // Title and body characters in one model call. Past this the model misses
    // crisis posts: 20 posts of 10,000 characters did, 5 did not. A longer post
    // goes alone
    batchMaxChars: 50000,
    timeoutMs: 10000,
    maxOutputTokens: 1500,
    // Failed tries per post text, then the post waits retryAfterMs (or an edit)
    // before the tries start again. Until classified, a post stays out of
    // low-mood recommendations
    maxAttempts: 5,
    retryAfterMs: dayInMs,
    intervalMs: 5 * minuteInMs
}
