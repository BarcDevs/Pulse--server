import {
    buildReminderConsent,
    buildTermsAcceptance,
    canSendReminderEmail,
    sanitizeUserData
} from '../../lib/authHelpers'
import { createMockUser } from '../setup/testSetup'

describe('buildTermsAcceptance', () => {
    it('stamps the server time and the version when the box was ticked', () => {
        const result = buildTermsAcceptance(true, '2026-12-09', '2026-12-10')

        expect(result.termsAcceptedAt).toBeInstanceOf(Date)
        expect(result.termsVersion).toBe('2026-12-09')
        expect(result.privacyVersion).toBe('2026-12-10')
    })

    it('records nothing without a tick', () => {
        expect(buildTermsAcceptance(false, '2026-12-09', '2026-12-10')).toEqual({})
        expect(buildTermsAcceptance(undefined, '2026-12-09', '2026-12-10')).toEqual({})
    })
})

describe('buildReminderConsent', () => {
    it('stamps the time and makes a 64 character token when ticked', () => {
        const result = buildReminderConsent(true)

        expect(result.reminderEmailsConsentAt).toBeInstanceOf(Date)
        expect(result.reminderUnsubToken).toMatch(/^[0-9a-f]{64}$/)
    })

    it('gives a different token each time', () => {
        expect(buildReminderConsent(true).reminderUnsubToken)
            .not.toBe(buildReminderConsent(true).reminderUnsubToken)
    })

    it('records nothing without a tick', () => {
        expect(buildReminderConsent(false)).toEqual({})
        expect(buildReminderConsent(undefined)).toEqual({})
    })
})

describe('canSendReminderEmail', () => {
    it('is false without consent', () => {
        expect(canSendReminderEmail({})).toBe(false)
    })

    it('is true with consent and no unsubscribe', () => {
        expect(canSendReminderEmail({
            reminderEmailsConsentAt: new Date()
        })).toBe(true)
    })

    it('is false after an unsubscribe', () => {
        expect(canSendReminderEmail({
            reminderEmailsConsentAt: new Date(),
            reminderEmailsUnsubAt: new Date()
        })).toBe(false)
    })
})

describe('sanitizeUserData needsTermsAcceptance', () => {
    it('is true for an account without recorded consent', () => {
        const user = createMockUser({ isGuest: false, termsAcceptedAt: null })

        expect(sanitizeUserData(user).needsTermsAcceptance).toBe(true)
    })

    it('is false once accepted', () => {
        const user = createMockUser({ isGuest: false, termsAcceptedAt: new Date() })

        expect(sanitizeUserData(user).needsTermsAcceptance).toBe(false)
    })

    it('is false for a guest', () => {
        const user = createMockUser({ isGuest: true, termsAcceptedAt: null })

        expect(sanitizeUserData(user).needsTermsAcceptance).toBe(false)
    })

    it('never exposes the consent columns', () => {
        const user = createMockUser({
            termsAcceptedAt: new Date(),
            termsVersion: '2026-12-09',
            privacyVersion: '2026-12-10',
            reminderEmailsConsentAt: new Date(),
            reminderUnsubToken: 'secret'
        })

        expect(Object.keys(sanitizeUserData(user))).not.toEqual(
            expect.arrayContaining(['reminderUnsubToken'])
        )
        expect(sanitizeUserData(user)).not.toHaveProperty('termsVersion')
        expect(sanitizeUserData(user)).not.toHaveProperty('reminderEmailsConsentAt')
    })
})
