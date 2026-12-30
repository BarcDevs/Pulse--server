import type { Request } from 'express'
import {
    BlockList,
    isIP
} from 'net'

import { funnelConfig } from '../../config'

// Set by Cloudflare to the visitor's address. req.ip is the last proxy hop
const connectingIpHeader = 'cf-connecting-ip'

const familyOf = (address: string) => {
    const version = isIP(address)

    if (!version) return null

    return version === 4 ? 'ipv4' : 'ipv6'
}

const addEntry = (
    list: BlockList,
    entry: string
) => {
    const [address, prefix] = entry.trim().split('/')
    const family = familyOf(address)

    if (!family) return

    try {
        if (prefix) list.addSubnet(
            address,
            Number(prefix),
            family
        )
        else list.addAddress(address, family)
    } catch {
        // A bad prefix only loses its own entry
    }
}

export const isExcludedFromFunnel = (req: Request): boolean => {
    if (!funnelConfig.excludedIps) return false

    const address = req.header(connectingIpHeader) ?? req.ip ?? ''
    const family = familyOf(address)

    if (!family) return false

    const list = new BlockList()
    funnelConfig.excludedIps
        .split(',')
        .forEach(entry => addEntry(list, entry))

    return list.check(address, family)
}
