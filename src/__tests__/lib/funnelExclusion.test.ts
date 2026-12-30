import type { Request } from 'express'

import { funnelConfig } from '../../../config'
import { isExcludedFromFunnel } from '../../lib/funnelExclusion'

jest.mock('../../../config', () => ({
    funnelConfig: { excludedIps: '' }
}))

const request = (
    ip: string,
    connectingIp?: string
) => ({
    ip,
    header: (name: string) => name === 'cf-connecting-ip'
        ? connectingIp
        : undefined
}) as unknown as Request

describe('isExcludedFromFunnel', () => {
    beforeEach(() => {
        funnelConfig.excludedIps = '203.0.113.7, 198.51.100.0/24,2001:db8:1:2::/64, nonsense, 10.0.0.0/99'
    })

    it.each([
        ['a listed IPv4 address', request('203.0.113.7')],
        ['an address inside a listed IPv4 range', request('198.51.100.200')],
        ['an address inside a listed IPv6 range', request('2001:db8:1:2:abcd::1')],
        ['an IPv4-mapped IPv6 address', request('::ffff:203.0.113.7')],
        ['the address Cloudflare reports', request('172.18.0.2', '203.0.113.7')]
    ])('excludes %s', (_name, req) => {
        expect(isExcludedFromFunnel(req)).toBe(true)
    })

    it.each([
        ['another address', request('203.0.113.8')],
        ['another IPv6 network', request('2001:db8:1:3::1')],
        ['a listed proxy address with another visitor', request('203.0.113.7', '192.0.2.1')],
        ['a missing address', request('')]
    ])('counts %s', (_name, req) => {
        expect(isExcludedFromFunnel(req)).toBe(false)
    })

    it('counts everyone when the list is empty', () => {
        funnelConfig.excludedIps = ''

        expect(isExcludedFromFunnel(request('203.0.113.7'))).toBe(false)
    })
})
