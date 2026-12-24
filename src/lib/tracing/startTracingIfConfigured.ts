import {
    DEFAULT_SAMPLE_RATIO,
    SHUTDOWN_FLUSH_MS,
    TRACES_ENDPOINT_ENV,
    TRACES_SAMPLE_RATIO_ENV
} from '../../constants/tracing'

import type * as Tracing from './startTracing'

const readSampleRatio = (): number => {
    const value = process.env[TRACES_SAMPLE_RATIO_ENV]
    const ratio = value ? Number(value) : DEFAULT_SAMPLE_RATIO

    if (!(ratio >= 0 && ratio <= 1))
        throw new Error(`${TRACES_SAMPLE_RATIO_ENV} must be between 0 and 1`)

    return ratio
}

// Runs before the app and its config exist, so it reads the environment itself.
// Without an address nothing is loaded and tracing costs no memory
export const startTracingIfConfigured = (options: Tracing.TracingOptions): void => {
    if (!process.env[TRACES_ENDPOINT_ENV]) return

    // Loaded here and not at the top, and synchronously: the app's own imports
    // follow right after and must find the instrumentation in place
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { startTracing } = require('./startTracing') as typeof Tracing
    const provider = startTracing({
        ...options,
        sampleRatio: readSampleRatio()
    })

    // Runs when the app has closed everything and nothing else is left to do, so
    // exiting here cuts no work. An unreachable trace server
    // delays it by a few seconds at most
    process.once('beforeExit', () => {
        const giveUp = new Promise(resolve =>
            setTimeout(resolve, SHUTDOWN_FLUSH_MS))

        Promise.race([provider.shutdown(), giveUp])
            .catch(() => undefined)
            // eslint-disable-next-line no-process-exit
            .finally(() => process.exit())
    })
}
