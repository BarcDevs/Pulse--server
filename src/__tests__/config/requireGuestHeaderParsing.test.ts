describe('REQUIRE_GUEST_HEADER parsing', () => {
    const original = process.env.REQUIRE_GUEST_HEADER

    const loadConfig = (value?: string) => {
        if (value === undefined) delete process.env.REQUIRE_GUEST_HEADER
        else process.env.REQUIRE_GUEST_HEADER = value
        let loaded: { authConfig: { requireGuestHeader: boolean } } | undefined
        jest.isolateModules(() => {
            loaded = require('../../../config')
        })
        return loaded!
    }

    afterEach(() => {
        if (original === undefined) delete process.env.REQUIRE_GUEST_HEADER
        else process.env.REQUIRE_GUEST_HEADER = original
    })

    it.each(['TRUE', '1', 'yes'])('refuses to start for %s', value => {
        expect(() => loadConfig(value)).toThrow('REQUIRE_GUEST_HEADER')
    })

    it.each([
        ['true', true],
        ['false', false]
    ])('accepts %s', (value, expected) => {
        expect(loadConfig(value).authConfig.requireGuestHeader).toBe(expected)
    })

    it('keeps the file value when unset', () => {
        expect(loadConfig().authConfig.requireGuestHeader).toBe(false)
    })
})
