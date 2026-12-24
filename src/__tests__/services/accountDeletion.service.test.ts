import { chatConfig } from '../../../config'
import { ACCOUNT_DELETION_GRACE_DAYS } from '../../constants/auth/authRules'
import { dayInMs } from '../../constants/time'
import {
    purgeExpiredAccounts,
    scheduleAccountPurge
} from '../../services/accountDeletionService'
import { prismaMock } from '../setup/jestSetup'

const fetchMock = jest.fn()

const expiredIds = (...ids: string[]) =>
    prismaMock.user.findMany.mockResolvedValue(
        ids.map((id) => ({ id })) as never
    )

const pendingIds = (...ids: string[]) =>
    prismaMock.pendingChatErasure.findMany.mockResolvedValue(
        ids.map((userId) => ({ userId })) as never
    )

describe('accountDeletionService', () => {
    beforeEach(() => {
        chatConfig.url = ''
        chatConfig.apiVersion = ''
        fetchMock.mockReset()
        global.fetch = fetchMock
        prismaMock.user.deleteMany.mockResolvedValue({ count: 1 })
        pendingIds()
    })

    describe('purgeExpiredAccounts', () => {
        it('looks only at deactivated accounts past the grace period', async () => {
            expiredIds('u1', 'u2')
            const before = Date.now()

            const count = await purgeExpiredAccounts()
            const after = Date.now()

            expect(count).toBe(2)
            const { where } = prismaMock.user.findMany
                .mock.calls[0][0]!
            const cutoff = (where!.deletedAt as { lte: Date }).lte
            const grace = ACCOUNT_DELETION_GRACE_DAYS * dayInMs
            expect(cutoff.getTime())
                .toBeGreaterThanOrEqual(before - grace)
            expect(cutoff.getTime())
                .toBeLessThanOrEqual(after - grace)
            expect(prismaMock.user.deleteMany).toHaveBeenCalledWith({
                where: {
                    id: 'u1',
                    active: false,
                    deletedAt: { lte: cutoff }
                }
            })
            expect(prismaMock.pendingChatErasure.create).toHaveBeenCalledTimes(2)
        })

        it('notes nothing for an account restored in the meantime', async () => {
            expiredIds('u1')
            prismaMock.user.deleteMany.mockResolvedValue({ count: 0 })

            expect(await purgeExpiredAccounts()).toBe(0)
            expect(prismaMock.pendingChatErasure.create).not.toHaveBeenCalled()
        })

        it('keeps the list while chat is off', async () => {
            expiredIds()
            pendingIds('u1')

            await purgeExpiredAccounts()

            expect(fetchMock).not.toHaveBeenCalled()
            expect(prismaMock.pendingChatErasure.delete).not.toHaveBeenCalled()
        })

        describe('with chat on', () => {
            beforeEach(() => {
                chatConfig.url = 'http://chat:8080'
                chatConfig.apiVersion = 'v1'
                expiredIds()
            })

            it('erases the chat data of each listed account', async () => {
                pendingIds('u1', 'u2')
                fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

                await purgeExpiredAccounts()

                expect(fetchMock).toHaveBeenCalledTimes(2)
                const [url, init] = fetchMock.mock.calls[0]
                expect(String(url)).toBe('http://chat:8080/api/v1/chat/conversations')
                expect((init as RequestInit).method).toBe('DELETE')
                expect((init as RequestInit).headers).toMatchObject({
                    'X-User-ID': 'u1'
                })
                expect(prismaMock.pendingChatErasure.delete).toHaveBeenCalledTimes(2)
            })

            it('keeps an account listed when its erase failed', async () => {
                pendingIds('u1', 'u2')
                fetchMock
                    .mockRejectedValueOnce(new Error('chat down'))
                    .mockResolvedValueOnce(new Response(null, { status: 204 }))

                await purgeExpiredAccounts()

                expect(prismaMock.pendingChatErasure.delete).toHaveBeenCalledTimes(1)
                expect(prismaMock.pendingChatErasure.delete).toHaveBeenCalledWith({
                    where: { userId: 'u2' }
                })
            })
        })
    })

    describe('scheduleAccountPurge', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())

        it('runs at startup and then once a day', async () => {
            expiredIds()

            scheduleAccountPurge()
            expect(prismaMock.user.findMany)
                .toHaveBeenCalledTimes(1)

            await jest.advanceTimersByTimeAsync(dayInMs)
            expect(prismaMock.user.findMany)
                .toHaveBeenCalledTimes(2)
        })

        it('keeps running after a failed purge', async () => {
            prismaMock.user.findMany
                .mockRejectedValueOnce(new Error('db down'))
                .mockResolvedValue([])

            scheduleAccountPurge()
            await jest.advanceTimersByTimeAsync(dayInMs)

            expect(prismaMock.user.findMany)
                .toHaveBeenCalledTimes(2)
        })
    })
})
