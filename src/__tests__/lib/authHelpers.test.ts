import { buildTermsAcceptance } from '../../lib/authHelpers'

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
