import { scrubDiagnostics } from '../../lib/scrubDiagnostics'

describe('scrubDiagnostics', () => {
    it('replaces an email', () => {
        expect(scrubDiagnostics('write to a.b@example.co.il now'))
            .toBe('write to [email] now')
    })

    it('replaces a number with 9 or more digits, separators included', () => {
        expect(scrubDiagnostics('phone +972 50-123-4567'))
            .toBe('phone [number]')
        expect(scrubDiagnostics('order 12345678 is short'))
            .toBe('order 12345678 is short')
    })

    it.each([
        ['a long hex string', 'f'.repeat(40)],
        ['a long base64 string', 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo0123456789+/=='],
        ['a JWT', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJl']
    ])('replaces %s', (_name, token) => {
        expect(scrubDiagnostics(`token ${token} end`))
            .toBe('token [token] end')
    })

    it('leaves ordinary short words and numbers alone', () => {
        expect(scrubDiagnostics('Safari 18.2 on iPhone, 390x844'))
            .toBe('Safari 18.2 on iPhone, 390x844')
    })

    it('scrubs object keys too', () => {
        expect(scrubDiagnostics({ 'user@x.com': 'ok' }))
            .toEqual({ '[email]': 'ok' })
    })

    it('scrubs strings inside nested objects and arrays and keeps other types', () => {
        expect(scrubDiagnostics({
            a: { b: ['x@y.com', 3, true, null] },
            c: 'plain'
        })).toEqual({
            a: { b: ['[email]', 3, true, null] },
            c: 'plain'
        })
    })
})
