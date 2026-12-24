import type {
    ReadableSpan,
    SpanExporter
} from '@opentelemetry/sdk-trace'

import { EXPORTED_ATTRIBUTES } from '../../constants/tracing'

// A view over the span: its methods still work, and the span itself is not
// changed. Events and the status message are dropped because both carry error
// texts, which can quote user data
const scrubSpan = (span: ReadableSpan): ReadableSpan =>
    Object.create(span, {
        attributes: {
            value: Object.fromEntries(
                Object.entries(span.attributes)
                    .filter(([name]) => EXPORTED_ATTRIBUTES.includes(name))
            )
        },
        events: { value: [] },
        status: { value: { code: span.status.code } }
    }) as ReadableSpan

export const scrubSpans = (exporter: SpanExporter): SpanExporter => ({
    export: (spans, done) => exporter.export(spans.map(scrubSpan), done),
    forceFlush: async () => exporter.forceFlush?.(),
    shutdown: () => exporter.shutdown()
})
