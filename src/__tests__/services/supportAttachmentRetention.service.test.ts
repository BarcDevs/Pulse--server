import { supportAttachmentRetentionMs } from '../../constants/support/supportReport'
import {
    purgeExpiredSupportAttachments,
    scheduleSupportAttachmentRetention
} from '../../services/supportAttachmentRetentionService'
import { scheduleDailyJob } from '../../utils/scheduleDailyJob'
import { prismaMock } from '../setup/jestSetup'

jest.mock('../../utils/scheduleDailyJob')

describe('supportAttachmentRetentionService', () => {
    describe('purgeExpiredSupportAttachments', () => {
        it('deletes only attachments older than 90 days', async () => {
            prismaMock.supportTicketAttachment.deleteMany
                .mockResolvedValue({ count: 2 })
            const before = Date.now()

            const count = await purgeExpiredSupportAttachments()
            const after = Date.now()

            expect(count).toBe(2)
            const { where } = prismaMock.supportTicketAttachment
                .deleteMany.mock.calls[0][0]!
            const cutoff = (where!.createdAt as { lt: Date }).lt.getTime()
            expect(cutoff).toBeGreaterThanOrEqual(
                before - supportAttachmentRetentionMs
            )
            expect(cutoff).toBeLessThanOrEqual(
                after - supportAttachmentRetentionMs
            )
        })

        it('never touches the ticket rows', async () => {
            prismaMock.supportTicketAttachment.deleteMany
                .mockResolvedValue({ count: 0 })

            expect(await purgeExpiredSupportAttachments()).toBe(0)
            expect(prismaMock.supportTicket.deleteMany)
                .not.toHaveBeenCalled()
        })
    })

    describe('scheduleSupportAttachmentRetention', () => {
        it('runs the purge as a daily job', () => {
            scheduleSupportAttachmentRetention()

            expect(scheduleDailyJob).toHaveBeenCalledWith(
                'Support attachment retention failed',
                purgeExpiredSupportAttachments
            )
        })
    })
})
