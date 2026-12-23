import argon2 from 'argon2'

import { verifyArgon2 } from '../../lib/argon2SelfTest'
import logger from '../../utils/logger'

jest.mock('../../utils/logger', () => ({
    __esModule: true,
    default: {
        info: jest.fn(),
        error: jest.fn(),
        warn: jest.fn()
    }
}))

describe('verifyArgon2', () => {
    afterEach(() => {
        jest.restoreAllMocks()
        jest.clearAllMocks()
    })

    it('hashes and verifies a throwaway value and logs ok with the platform', async () => {
        await expect(verifyArgon2()).resolves.toBe(true)

        expect(logger.info).toHaveBeenCalledWith(
            `argon2 self-test ok (${process.platform} ${process.arch})`
        )
        expect(logger.error).not.toHaveBeenCalled()
    })

    it('logs the error and resolves false when the native binding fails', async () => {
        jest.spyOn(argon2, 'hash').mockRejectedValue(new Error('No native build was found'))

        await expect(verifyArgon2()).resolves.toBe(false)

        expect(logger.error).toHaveBeenCalledWith(
            'argon2 self-test failed',
            { error: 'No native build was found' }
        )
    })

    it('logs and resolves false when the hash does not verify', async () => {
        jest.spyOn(argon2, 'verify').mockResolvedValue(false)

        await expect(verifyArgon2()).resolves.toBe(false)

        expect(logger.error).toHaveBeenCalledWith(
            'argon2 self-test failed: the hash did not verify'
        )
    })
})
