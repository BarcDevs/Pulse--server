import { createHash } from 'node:crypto'

import { appConfig } from '../../config'
import {
    embeddingConfig,
    embeddingSweepConfig
} from '../constants/recommendations/embeddings'
import { chunkText } from '../lib/recommendations/chunkText'
import { embedTexts } from '../lib/recommendations/embeddingClient'
import {
    countPendingPosts,
    findPendingPosts,
    findStoredHash,
    markChecked,
    replacePostEmbeddings
} from '../models/postEmbeddingModel'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

const { modelId } = embeddingConfig

const hashOf = (text: string) =>
    createHash('sha256').update(text).digest('hex')

type Post = {
    id: string
    title: string
    body: string
}

// Post text is user content: nothing here logs it
const embedPost = async ({
    id,
    title,
    body
}: Post) => {
    const text = `${title}\n${body}`
    const hash = hashOf(text)

    if (await findStoredHash(id, modelId) === hash) {
        await markChecked(id, modelId)

        return
    }

    const vectors = await embedTexts(chunkText(text), 'search_document')

    await replacePostEmbeddings(
        id,
        modelId,
        hash,
        vectors
    )
}

// One pass over every pending post, in rounds of batchSize. A post that fails
// is logged and left for the next pass; the pass moves on to the next post.
// Returns how many posts were embedded or confirmed up to date
export const sweepPostEmbeddings = async (): Promise<number> => {
    const backlog = await countPendingPosts(modelId)

    if (!backlog) return 0

    logger.info(`Embedding sweep: ${backlog} posts pending`)

    let done = 0
    let failed = 0
    let afterId = ''

    for (;;) {
        const posts = await findPendingPosts(
            modelId,
            afterId,
            embeddingSweepConfig.batchSize
        )

        if (!posts.length) break

        for (const post of posts) {
            try {
                await embedPost(post)
                done += 1
            } catch (error) {
                failed += 1
                logger.error(
                    `Embedding failed for post ${post.id}`,
                    toLoggableError(error)
                )
            }
        }

        afterId = posts[posts.length - 1].id
    }

    logger.info(`Embedding sweep: ${done} done, ${failed} failed`)

    return done
}

let running = false

// Every intervalMs, and once at start. A pass still running when the next tick
// comes is not started twice
export const scheduleEmbeddingSweep = () => {
    if (!appConfig.ragEnabled) return

    const run = async () => {
        if (running) return

        running = true

        try {
            await sweepPostEmbeddings()
        } catch (error) {
            logger.error('Embedding sweep failed', toLoggableError(error))
        } finally {
            running = false
        }
    }

    void run()
    setInterval(run, embeddingSweepConfig.intervalMs).unref()
}
