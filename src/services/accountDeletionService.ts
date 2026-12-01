import { ACCOUNT_DELETION_GRACE_DAYS } from '../constants/auth/authRules'
import { dayInMs } from '../constants/time'
import { isChatEnabled } from '../lib/chat/chatClient'
import {
    deleteAccountsByIds,
    findAccountIdsDeletedBefore
} from '../models/accountDeletionModel'
import logger from '../utils/logger'
import { scheduleDailyJob } from '../utils/scheduleDailyJob'

import { deleteAllChatData } from './chatService'

// Chat history lives in the chat service, so the cascade cannot reach it.
// An account is purged only after its chat data is gone; when the chat
// service fails, that account waits for the next daily run.
const eraseChatData = async (ids: string[]): Promise<string[]> => {
    if (!isChatEnabled()) return ids

    const erased: string[] = []

    for (const id of ids) {
        try {
            await deleteAllChatData(id)
            erased.push(id)
        } catch (error) {
            logger.warn(
                `Chat data not erased, account purge postponed: ${(error as Error).message}`
            )
        }
    }

    return erased
}

export const purgeExpiredAccounts = async (): Promise<number> => {
    const cutoff = new Date(
        Date.now() - ACCOUNT_DELETION_GRACE_DAYS * dayInMs
    )

    const ids = await eraseChatData(await findAccountIdsDeletedBefore(cutoff))

    if (ids.length === 0) return 0

    const { count } = await deleteAccountsByIds(ids)

    if (count)
        logger.info(`Purged ${count} accounts past the deletion grace period`)

    return count
}

export const scheduleAccountPurge = () =>
    scheduleDailyJob('Account purge failed', purgeExpiredAccounts)
