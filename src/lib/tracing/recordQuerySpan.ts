import { SpanKind, trace } from '@opentelemetry/api'

import { TRACER_NAME } from '../../constants/tracing'

type FinishedQuery = {
    timestamp: Date
    duration: number
    query: string
}

const TABLE_PATTERN = /(?:FROM|INTO|UPDATE)\s+(?:"[^"]+"\.)?"([^"]+)"/i

// Prisma reports a query after it ended, so the span is written backwards. Only
// the operation and the table are kept, never the SQL. Queries outside a request
// or a job are skipped: each would be a trace of its own
export const recordQuerySpan = ({
    timestamp,
    duration,
    query
}: FinishedQuery): void => {
    if (!trace.getActiveSpan()?.isRecording()) return

    const operation = query.trimStart().split(/\s/, 1)[0].toUpperCase()
    const table = TABLE_PATTERN.exec(query)?.[1]
    const startTime = timestamp.getTime()

    trace.getTracer(TRACER_NAME)
        .startSpan([operation, table].filter(Boolean).join(' '), {
            kind: SpanKind.CLIENT,
            startTime,
            attributes: {
                'db.system.name': 'postgresql',
                'db.operation.name': operation,
                ...(table && { 'db.collection.name': table })
            }
        })
        .end(startTime + duration)
}
