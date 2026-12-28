import { supportAttachmentRetentionMs } from '../constants/support/supportReport'
import { deleteAttachmentsCreatedBefore } from '../models/supportTicketModel'
import logger from '../utils/logger'
import { scheduleDailyJob } from '../utils/scheduleDailyJob'

// A screenshot goes 90 days after it was sent. The ticket, its message and its
// scrubbed diagnostics stay until the ticket's own retention removes them
export const purgeExpiredSupportAttachments = async (): Promise<number> => {
    const { count } = await deleteAttachmentsCreatedBefore(
        new Date(Date.now() - supportAttachmentRetentionMs)
    )

    if (count)
        logger.info(`Purged ${count} support attachments past retention`)

    return count
}

export const scheduleSupportAttachmentRetention = () =>
    scheduleDailyJob(
        'Support attachment retention failed',
        purgeExpiredSupportAttachments
    )
