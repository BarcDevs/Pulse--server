import { appConfig } from '../../config'
import { riskFlagConfig } from '../constants/recommendations/riskFlag'
import { postContentHash } from '../lib/recommendations/postContentHash'
import { classifyPosts } from '../lib/recommendations/riskClassifier'
import { splitByLength } from '../lib/recommendations/splitByLength'
import {
    countPendingPosts,
    countStuckPosts,
    findAssessments,
    findPendingPosts,
    markChecked,
    saveAssessment
} from '../models/postRiskAssessmentModel'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

import { hasPaidGoogleKey } from './aiProviders/ProviderFactory'

const {
    modelId,
    maxAttempts,
    retryAfterMs,
    batchSize,
    batchMaxChars
} = riskFlagConfig

type Post = {
    id: string
    title: string
    body: string
}

type Assessment = Awaited<ReturnType<typeof findAssessments>>[number]

const hasVerdictFor = (
    existing: Assessment | undefined,
    hash: string
) => existing?.contentHash === hash
    && existing.model === modelId
    && existing.flagged !== null

const retryCutoff = () => new Date(Date.now() - retryAfterMs)

const hasUsedAllTries = (
    existing: Assessment | undefined,
    hash: string
) => existing?.contentHash === hash
    && existing.flagged === null
    && existing.attempts >= maxAttempts

// Gave up recently: the wait before the tries start again is not over
const gaveUpOn = (
    existing: Assessment | undefined,
    hash: string,
    cutoff: Date
) => hasUsedAllTries(existing, hash)
    && existing !== undefined
    && existing.checkedAt >= cutoff

// A failed call gives no verdicts, so its posts count a failed try
const classifyGroup = async (posts: Post[]) => {
    try {
        return await classifyPosts(posts)
    } catch (error) {
        logger.error('Risk classification call failed', toLoggableError(error))

        return new Map<string, boolean>()
    }
}

// One round: classify the posts whose text has no verdict yet, in calls of at
// most batchMaxChars. A post the model did not answer for, or all the posts of a
// call that fails, gets a failed try. Returns how many posts were settled. Post text is
// user content: nothing here logs it
const sweepRound = async (
    posts: Post[],
    cutoff: Date
): Promise<number> => {
    const stored = new Map(
        (await findAssessments(posts.map(({ id }) => id)))
            .map((row) => [row.postId, row])
    )
    const toClassify: Post[] = []
    let settled = 0

    for (const post of posts) {
        const hash = postContentHash(post.title, post.body)
        const existing = stored.get(post.id)

        if (
            hasVerdictFor(existing, hash)
            || gaveUpOn(
                existing,
                hash,
                cutoff
            )
        ) {
            await markChecked(post.id)
            settled += 1
        } else toClassify.push(post)
    }

    if (!toClassify.length) return settled

    const verdicts = new Map<string, boolean>()

    for (const group of splitByLength(toClassify, batchMaxChars)) {
        for (const [id, flagged] of await classifyGroup(group)) {
            verdicts.set(id, flagged)
        }
    }

    for (const post of toClassify) {
        const hash = postContentHash(post.title, post.body)
        const flagged = verdicts.get(post.id)

        if (flagged !== undefined) {
            await saveAssessment({
                postId: post.id,
                contentHash: hash,
                flagged,
                model: modelId,
                attempts: 0
            })
            settled += 1
            continue
        }

        const existing = stored.get(post.id)
        const carried = existing?.contentHash === hash
            && !hasUsedAllTries(existing, hash)
            ? existing.attempts
            : 0
        const attempts = carried + 1

        await saveAssessment({
            postId: post.id,
            contentHash: hash,
            flagged: null,
            model: modelId,
            attempts
        })

        if (attempts === maxAttempts) {
            logger.error(`Risk classification gave up on post ${post.id}`)
        }
    }

    return settled
}

// One pass over every pending post, in rounds of batchSize. A round that fails
// is logged and its posts wait for the next pass
export const sweepPostRisk = async (): Promise<number> => {
    if (!hasPaidGoogleKey()) {
        logger.error('Risk sweep skipped: production needs a paid GOOGLE_AI_API_KEY, different from the free key')

        return 0
    }

    const stuck = await countStuckPosts(modelId, maxAttempts)

    if (stuck) {
        logger.error(
            `Risk sweep: ${stuck} posts unclassified after ${maxAttempts} tries`
        )
    }

    const cutoff = retryCutoff()
    const backlog = await countPendingPosts(
        modelId,
        maxAttempts,
        cutoff
    )

    if (!backlog) return 0

    logger.info(`Risk sweep: ${backlog} posts pending`)

    let done = 0
    let afterId = ''

    for (;;) {
        const posts = await findPendingPosts(
            modelId,
            maxAttempts,
            cutoff,
            afterId,
            batchSize
        )

        if (!posts.length) break

        done += await sweepRound(posts, cutoff)
        afterId = posts[posts.length - 1].id
    }

    logger.info(`Risk sweep: ${done} of ${backlog} settled`)

    return done
}

let running = false

// Every intervalMs, and once at start; only when the risk flag is on. A pass
// still running when the next tick comes is not started twice
export const scheduleRiskSweep = () => {
    if (!appConfig.riskFlagEnabled) return

    const run = async () => {
        if (running) return

        running = true

        try {
            await sweepPostRisk()
        } catch (error) {
            logger.error('Risk sweep failed', toLoggableError(error))
        } finally {
            running = false
        }
    }

    void run()
    setInterval(run, riskFlagConfig.intervalMs).unref()
}
