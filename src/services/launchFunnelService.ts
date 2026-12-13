import { isIssuedLaunchToken } from '../lib/launchTokenCheck'
import * as launchFunnelModel from '../models/launchFunnelModel'
import { toLoggableError } from '../utils/loggableError'
import logger from '../utils/logger'

export type LaunchFunnel = {
    opened: string[]
    guests: string[]
    registered: string[]
}

// A made-up code is dropped and the caller learns nothing; only the log says so
const markIfIssued = async (
    token: string,
    mark: (issued: string) => Promise<void>
): Promise<void> => {
    if (await isIssuedLaunchToken(token))
        return mark(token)

    logger.info('Launch funnel code not issued, dropped')
}

// A failed check must not fail the open call: the cookie still has to be set
export const recordOpened = async (token: string): Promise<void> => {
    try {
        await markIfIssued(token, launchFunnelModel.markOpened)
    } catch (error) {
        logger.warn(
            'Launch funnel open not recorded',
            toLoggableError(error)
        )
    }
}

export const recordGuest = (token: string) =>
    markIfIssued(token, launchFunnelModel.markGuest)

export const recordRegistered = (token: string) =>
    markIfIssued(token, launchFunnelModel.markRegistered)

// Guest and registered tokens are each a subset of opened ones. A guest who
// upgrades is in both lists; a visitor who signs up directly is only registered
export const getFunnel = async (): Promise<LaunchFunnel> => {
    const rows = await launchFunnelModel.getAllTokens()

    return {
        opened: rows.map(({ token }) => token),
        guests: rows
            .filter(({ guestAt }) => guestAt)
            .map(({ token }) => token),
        registered: rows
            .filter(({ registeredAt }) => registeredAt)
            .map(({ token }) => token)
    }
}
