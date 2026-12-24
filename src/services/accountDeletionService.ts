import { ACCOUNT_DELETION_GRACE_DAYS } from '../constants/auth/authRules'
import { dayInMs } from '../constants/time'
import { isChatEnabled } from '../lib/chat/chatClient'
import {
    deleteExpiredAccount,
    findAccountIdsDeletedBefore,
    findPendingChatErasures,
    removePendingChatErasure
} from '../models/accountDeletionModel'
import logger from '../utils/logger'
import { scheduleDailyJob } from '../utils/scheduleDailyJob'

import { deleteAllChatData } from './chatService'

// Chat history lives in the chat service, so the cascade cannot reach it.
// An account stays on the list until its chat data is gone; when the chat
// service fails, the next daily run tries again.
const erasePendingChatData = async (): Promise<void> => {
    if (!isChatEnabled()) return

    for (const id of await findPendingChatErasures()) {
        try {
            await deleteAllChatData(id)
            await removePendingChatErasure(id)
        } catch (error) {
            logger.warn(
                `Chat data not erased yet: ${(error as Error).message}`
            )
        }
    }
}

export const purgeExpiredAccounts = async (): Promise<number> => {
    const cutoff = new Date(
        Date.now() - ACCOUNT_DELETION_GRACE_DAYS * dayInMs
    )

    let count = 0
    for (const id of await findAccountIdsDeletedBefore(cutoff)) {
        if (await deleteExpiredAccount(id, cutoff)) count++
    }

    if (count)
        logger.info(`Purged ${count} accounts past the deletion grace period`)

    await erasePendingChatData()

    return count
}

export const scheduleAccountPurge = () =>
    scheduleDailyJob('Account purge failed', purgeExpiredAccounts)
