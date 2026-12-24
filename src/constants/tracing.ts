export const TRACER_NAME = 'pulse'

// Standard OpenTelemetry names, so the exporter reads its own address and
// OTEL_EXPORTER_OTLP_TRACES_HEADERS without any code of ours
export const TRACES_ENDPOINT_ENV = 'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT'
export const TRACES_SAMPLE_RATIO_ENV = 'OTEL_TRACES_SAMPLER_ARG'

export const DEFAULT_SAMPLE_RATIO = 0.1
export const EXPORT_TIMEOUT_MS = 3_000
export const SHUTDOWN_FLUSH_MS = 1_000
export const EXPORT_INTERVAL_MS = 5_000
export const EXPORT_BATCH_SIZE = 128
export const EXPORT_QUEUE_SIZE = 512

// Polled every few seconds, they would bury the real requests
export const UNTRACED_PATHS: readonly string[] = [
    '/api/status',
    '/api/ready'
]

export const TRACE_CONTEXT_HEADERS = [
    'traceparent',
    'tracestate'
] as const

// Everything else is dropped before it leaves the process. A list of what may
// leave, not of what may not: a new library version cannot start leaking a
// path, a query string, an IP or a user agent
export const EXPORTED_ATTRIBUTES: readonly string[] = [
    'http.request.method',
    'http.response.status_code',
    'http.route',
    'server.address',
    'server.port',
    'error.type',
    'express.type',
    'messaging.system',
    'messaging.operation',
    'messaging.destination',
    'messaging.destination_kind',
    'messaging.rabbitmq.routing_key',
    'db.system.name',
    'db.operation.name',
    'db.collection.name'
]
