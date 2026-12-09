import { buildTermsAcceptance } from '../../lib/authHelpers'

describe('buildTermsAcceptance', () => {
    it('stamps the server time and the version when the box was ticked', () => {
        const result = buildTermsAcceptance(true, 'terms:1;privacy:2')

        expect(result.termsAcceptedAt).toBeInstanceOf(Date)
        expect(result.termsVersion).toBe('terms:1;privacy:2')
    })

    it('records nothing without a tick', () => {
        expect(buildTermsAcceptance(false, 'terms:1;privacy:2')).toEqual({})
        expect(buildTermsAcceptance(undefined, 'terms:1;privacy:2')).toEqual({})
    })
})
