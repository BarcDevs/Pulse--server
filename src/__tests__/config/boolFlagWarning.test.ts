describe('REQUIRE_GUEST_HEADER spelling warning', () => {
    const original = process.env.REQUIRE_GUEST_HEADER
    let warn: jest.SpyInstance

    const loadConfig = (value?: string) => {
        if (value === undefined) delete process.env.REQUIRE_GUEST_HEADER
        else process.env.REQUIRE_GUEST_HEADER = value
        let loaded: { authConfig: { requireGuestHeader: boolean } } | undefined
        jest.isolateModules(() => {
            loaded = require('../../../config')
        })
        return loaded!
    }

    beforeEach(() => {
        warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    })

    afterEach(() => {
        warn.mockRestore()
        if (original === undefined) delete process.env.REQUIRE_GUEST_HEADER
        else process.env.REQUIRE_GUEST_HEADER = original
    })

    it.each(['TRUE', '1'])('warns for %s and keeps the flag false', value => {
        const { authConfig } = loadConfig(value)

        expect(authConfig.requireGuestHeader).toBe(false)
        expect(warn).toHaveBeenCalledTimes(1)
        expect(warn.mock.calls[0][0]).toContain('REQUIRE_GUEST_HEADER')
        expect(warn.mock.calls[0][0]).toContain('false')
    })

    it.each([undefined, 'true', 'false'])('stays silent for %s', value => {
        loadConfig(value)

        expect(warn).not.toHaveBeenCalled()
    })
})
