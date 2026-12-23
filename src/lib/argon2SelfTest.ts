import argon2 from 'argon2'

import logger from '../utils/logger'

// A throwaway value, never real data: proves the native binding loads and works in this image
const SELF_TEST_VALUE = 'argon2-self-test'

// Logs only; a failure must not stop startup, since logins still verify bcrypt hashes
export const verifyArgon2 = async (): Promise<boolean> => {
    try {
        const hash = await argon2.hash(SELF_TEST_VALUE)

        if (!await argon2.verify(hash, SELF_TEST_VALUE)) {
            logger.error('argon2 self-test failed: the hash did not verify')
            return false
        }

        logger.info(`argon2 self-test ok (${process.platform} ${process.arch})`)
        return true
    } catch (error) {
        logger.error('argon2 self-test failed', {
            error: error instanceof Error
                ? error.message
                : String(error)
        })
        return false
    }
}
