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
    prismaMock.user.updateManyAndReturn.mockResolvedValue(
        ids.map((id) => ({ id })) as never
    )

describe('accountDeletionService', () => {
    beforeEach(() => {
        chatConfig.url = ''
        chatConfig.apiVersion = ''
        fetchMock.mockReset()
        global.fetch = fetchMock
    })

    describe('purgeExpiredAccounts', () => {
        it('looks only at deactivated accounts past the grace period', async () => {
            expiredIds('u1', 'u2')
            prismaMock.user.deleteMany
                .mockResolvedValue({ count: 2 })
            const before = Date.now()

            const count = await purgeExpiredAccounts()
            const after = Date.now()

            expect(count).toBe(2)
            const { where } = prismaMock.user.updateManyAndReturn
                .mock.calls[0][0]!
            expect(where).toEqual({
                active: false,
                deletedAt: { lte: expect.any(Date) }
            })
            const cutoff = (where!.deletedAt as { lte: Date }).lte
            const grace = ACCOUNT_DELETION_GRACE_DAYS * dayInMs
            expect(cutoff.getTime())
                .toBeGreaterThanOrEqual(before - grace)
            expect(cutoff.getTime())
                .toBeLessThanOrEqual(after - grace)
            expect(prismaMock.user.deleteMany).toHaveBeenCalledWith({
                where: {
                        id: { in: ['u1', 'u2'] },
                        active: false,
                        purgeStartedAt: { not: null }
                    }
            })
        })

        it('deletes nothing when no account has expired', async () => {
            expiredIds()

            expect(await purgeExpiredAccounts()).toBe(0)
            expect(prismaMock.user.deleteMany).not.toHaveBeenCalled()
        })

        describe('with chat on', () => {
            beforeEach(() => {
                chatConfig.url = 'http://chat:8080'
                chatConfig.apiVersion = 'v1'
            })

            it('erases the chat data of each account before deleting it', async () => {
                expiredIds('u1', 'u2')
                fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
                prismaMock.user.deleteMany
                    .mockResolvedValue({ count: 2 })

                await purgeExpiredAccounts()

                expect(fetchMock).toHaveBeenCalledTimes(2)
                const [url, init] = fetchMock.mock.calls[0]
                expect(String(url)).toBe('http://chat:8080/api/v1/chat/conversations')
                expect((init as RequestInit).method).toBe('DELETE')
                expect((init as RequestInit).headers).toMatchObject({
                    'X-User-ID': 'u1'
                })
                expect(prismaMock.user.deleteMany).toHaveBeenCalledWith({
                    where: {
                        id: { in: ['u1', 'u2'] },
                        active: false,
                        purgeStartedAt: { not: null }
                    }
                })
            })

            it('postpones an account whose chat data could not be erased', async () => {
                expiredIds('u1', 'u2')
                fetchMock
                    .mockRejectedValueOnce(new Error('chat down'))
                    .mockResolvedValueOnce(new Response(null, { status: 204 }))
                prismaMock.user.deleteMany
                    .mockResolvedValue({ count: 1 })

                await purgeExpiredAccounts()

                expect(prismaMock.user.deleteMany).toHaveBeenCalledWith({
                    where: {
                        id: { in: ['u2'] },
                        active: false,
                        purgeStartedAt: { not: null }
                    }
                })
            })

            it('deletes no account when chat is down for all of them', async () => {
                expiredIds('u1')
                fetchMock.mockRejectedValue(new Error('chat down'))

                expect(await purgeExpiredAccounts()).toBe(0)
                expect(prismaMock.user.deleteMany).not.toHaveBeenCalled()
            })
        })
    })

    describe('scheduleAccountPurge', () => {
        beforeEach(() => jest.useFakeTimers())
        afterEach(() => jest.useRealTimers())

        it('runs at startup and then once a day', async () => {
            expiredIds()

            scheduleAccountPurge()
            expect(prismaMock.user.updateManyAndReturn)
                .toHaveBeenCalledTimes(1)

            await jest.advanceTimersByTimeAsync(dayInMs)
            expect(prismaMock.user.updateManyAndReturn)
                .toHaveBeenCalledTimes(2)
        })

        it('keeps running after a failed purge', async () => {
            prismaMock.user.updateManyAndReturn
                .mockRejectedValueOnce(new Error('db down'))
                .mockResolvedValue([])

            scheduleAccountPurge()
            await jest.advanceTimersByTimeAsync(dayInMs)

            expect(prismaMock.user.updateManyAndReturn)
                .toHaveBeenCalledTimes(2)
        })
    })
})
