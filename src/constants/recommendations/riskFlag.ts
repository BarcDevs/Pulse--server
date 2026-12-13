import { dayInMs, minuteInMs } from '../time'

// The model that passed the held-out evaluation (stage 0b of the design)
export const riskFlagConfig = {
    modelId: 'gemini-3.1-flash-lite',
    batchSize: 20,
    timeoutMs: 10000,
    maxOutputTokens: 1500,
    // Failed tries per post text, then the post waits retryAfterMs (or an edit)
    // before the tries start again. Until classified, a post stays out of
    // low-mood recommendations
    maxAttempts: 5,
    retryAfterMs: dayInMs,
    intervalMs: 5 * minuteInMs
}
