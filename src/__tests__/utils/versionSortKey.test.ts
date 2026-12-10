import { versionSortKey } from '../../utils/versionSortKey'

describe('versionSortKey', () => {
    it('orders versions as numbers, not strings', () => {
        expect(versionSortKey('1.10.0')).toBeGreaterThan(versionSortKey('1.9.0'))
        expect(versionSortKey('2.0.0')).toBeGreaterThan(versionSortKey('1.999.999'))
    })

    it('packs major, minor and patch', () => {
        expect(versionSortKey('1.47.3')).toBe(1047003)
    })
})
