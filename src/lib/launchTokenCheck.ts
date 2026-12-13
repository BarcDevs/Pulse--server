import { launchFunnelConfig } from '../../config'
import { HttpStatusCodes } from '../constants/httpStatusCodes'
import { launchTokenCheckTimeoutMs } from '../constants/launchFunnel'

type LaunchCodeAnswer = { issued?: unknown }

// The open endpoint and the launch cookie are both under the visitor's control,
// so only the Launch Mailer can say whether it issued a code. Throws when it
// cannot say (no secret, no route, an error), so the caller keeps the cookie
// and checks again later
export const isIssuedLaunchToken = async (token: string): Promise<boolean> => {
    const { secret, issuedCodesUrl } = launchFunnelConfig

    if (!secret) throw new Error('Launch code check has no secret')

    const response = await fetch(`${issuedCodesUrl}/${token}`, {
        headers: { Authorization: `Bearer ${secret}` },
        redirect: 'error',
        signal: AbortSignal.timeout(launchTokenCheckTimeoutMs)
    })

    if (response.status !== HttpStatusCodes.OK)
        throw new Error(`Launch code check answered ${response.status}`)

    const { issued } = await response.json() as LaunchCodeAnswer

    if (typeof issued !== 'boolean')
        throw new Error('Launch code check gave no answer')

    return issued
}
