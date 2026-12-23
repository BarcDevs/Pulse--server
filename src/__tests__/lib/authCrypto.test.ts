import argon2 from 'argon2'
import jwt from 'jsonwebtoken'
import ms from 'ms'

import { authConfig } from '../../../config'
import { SESSION_EXPIRES_IN } from '../../constants/auth/authRules'
import { secondInMs } from '../../constants/time'
import { comparePassword, createToken, hashPassword } from '../../lib/authCrypto'
import { createMockUser } from '../setup/testSetup'

const lifetimeInMs = (token: string) => {
    const { iat, exp } = jwt.decode(token) as jwt.JwtPayload

    return (exp! - iat!) * secondInMs
}

describe('createToken', () => {
    it('should match the session cookie lifetime by default', () => {
        expect(lifetimeInMs(createToken(createMockUser())))
            .toBe(ms(SESSION_EXPIRES_IN))
    })

    it('should use the remember-me lifetime when remember is set', () => {
        expect(lifetimeInMs(createToken(createMockUser(), true)))
            .toBe(ms(authConfig.expiresIn))
    })
})


describe('comparePassword', () => {
    const password = 'Correct-Horse-1'
    const wrongPassword = 'Wrong-Horse-1'
    let bcryptHash: string
    let argon2Hash: string

    beforeAll(async () => {
        const bcryptStart = performance.now()
        bcryptHash = await hashPassword(password)
        const bcryptMs = performance.now() - bcryptStart

        const argon2Start = performance.now()
        argon2Hash = await argon2.hash(password, {
            type: argon2.argon2id,
            memoryCost: 19456,
            timeCost: 2,
            parallelism: 1
        })
        const argon2Ms = performance.now() - argon2Start

        console.info(
            `hash time bcrypt(12)=${bcryptMs.toFixed(1)}ms`
            + ` argon2id=${argon2Ms.toFixed(1)}ms`
        )
    })

    it('should write bcrypt hashes until the write switch', () => {
        expect(bcryptHash.startsWith('$2')).toBe(true)
    })

    it('should verify a bcrypt hash', async () => {
        await expect(comparePassword(password, bcryptHash))
            .resolves.toBe(true)
    })

    it('should reject a wrong password for a bcrypt hash', async () => {
        await expect(comparePassword(wrongPassword, bcryptHash))
            .resolves.toBe(false)
    })

    it('should verify an argon2id hash', async () => {
        expect(argon2Hash.startsWith('$argon2id$')).toBe(true)
        await expect(comparePassword(password, argon2Hash))
            .resolves.toBe(true)
    })

    it('should reject a wrong password for an argon2id hash', async () => {
        await expect(comparePassword(wrongPassword, argon2Hash))
            .resolves.toBe(false)
    })
})
