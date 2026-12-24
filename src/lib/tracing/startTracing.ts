import type { IncomingMessage } from 'http'

import {
    context,
    propagation,
    trace
} from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { W3CTraceContextPropagator } from '@opentelemetry/core'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { registerInstrumentations } from '@opentelemetry/instrumentation'
import { AmqplibInstrumentation } from '@opentelemetry/instrumentation-amqplib'
import { ExpressInstrumentation, ExpressLayerType } from '@opentelemetry/instrumentation-express'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import {
    BatchSpanProcessor,
    ParentBasedSampler,
    type SpanExporter,
    TraceIdRatioBasedSampler,
    TracerProvider
} from '@opentelemetry/sdk-trace'

import {
    EXPORT_BATCH_SIZE,
    EXPORT_INTERVAL_MS,
    EXPORT_QUEUE_SIZE,
    EXPORT_TIMEOUT_MS,
    TRACE_CONTEXT_HEADERS,
    UNTRACED_PATHS
} from '../../constants/tracing'

import { scrubSpans } from './scrubSpans'

export type TracingOptions = {
    serviceName: string
    // True where requests come from the internet: a trace started outside is
    // ignored, so a caller cannot pick the trace id or force sampling
    isPublicEntry: boolean
}

type StartOptions = TracingOptions & {
    sampleRatio: number
    exporter?: SpanExporter
}

const isUntraced = ({ url = '' }: IncomingMessage): boolean =>
    UNTRACED_PATHS.includes(url.split('?')[0])

// This hook is the one place that runs before the headers are read
const createIncomingFilter = (isPublicEntry: boolean) =>
    (request: IncomingMessage): boolean => {
        if (isPublicEntry)
            TRACE_CONTEXT_HEADERS.forEach((name) => {
                delete request.headers[name]
            })

        return isUntraced(request)
    }

export const startTracing = ({
    serviceName,
    isPublicEntry,
    sampleRatio,
    exporter = new OTLPTraceExporter({ timeoutMillis: EXPORT_TIMEOUT_MS })
}: StartOptions): TracerProvider => {
    const provider = new TracerProvider({
        resource: resourceFromAttributes({ 'service.name': serviceName }),
        sampler: new ParentBasedSampler({
            root: new TraceIdRatioBasedSampler(sampleRatio)
        }),
        spanProcessors: [
            new BatchSpanProcessor({
                exporter: scrubSpans(exporter),
                maxExportBatchSize: EXPORT_BATCH_SIZE,
                maxQueueSize: EXPORT_QUEUE_SIZE,
                scheduledDelayMillis: EXPORT_INTERVAL_MS,
                exportTimeoutMillis: EXPORT_TIMEOUT_MS
            })
        ]
    })

    context.setGlobalContextManager(
        new AsyncLocalStorageContextManager().enable()
    )
    // Trace context only. Baggage stays off: nothing here uses it, and its
    // parser is where the last denial of service advisory was
    propagation.setGlobalPropagator(new W3CTraceContextPropagator())
    trace.setGlobalTracerProvider(provider)

    registerInstrumentations({
        tracerProvider: provider,
        instrumentations: [
            new HttpInstrumentation({
                ignoreIncomingRequestHook: createIncomingFilter(isPublicEntry)
            }),
            new ExpressInstrumentation({
                ignoreLayersType: [
                    ExpressLayerType.MIDDLEWARE,
                    ExpressLayerType.ROUTER
                ]
            }),
            new AmqplibInstrumentation()
        ]
    })

    return provider
}
