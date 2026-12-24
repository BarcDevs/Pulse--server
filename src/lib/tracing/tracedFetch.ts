import {
    context,
    propagation,
    SpanKind,
    SpanStatusCode,
    trace
} from '@opentelemetry/api'

import { TRACER_NAME } from '../../constants/tracing'

type TracedRequest = Omit<RequestInit, 'headers'> & {
    headers?: Record<string, string>
}

type TraceOptions = {
    name: string
    // Only to our own services. The trace id is not sent to other companies
    isInternal: boolean
}

const FIRST_ERROR_STATUS = 400

// fetch does not go through Node's http module, so the instrumentation does not
// see it. The span ends when the answer starts, before its body is read
export const tracedFetch = (
    url: string | URL,
    { headers, ...request }: TracedRequest,
    { name, isInternal }: TraceOptions
): Promise<Response> =>
    trace.getTracer(TRACER_NAME).startActiveSpan(
        name,
        {
            kind: SpanKind.CLIENT,
            attributes: {
                'http.request.method': request.method ?? 'GET',
                'server.address': new URL(url).hostname
            }
        },
        async (span) => {
            const sentHeaders = { ...headers }

            if (isInternal)
                propagation.inject(context.active(), sentHeaders)

            try {
                const response = await fetch(url, {
                    ...request,
                    headers: sentHeaders
                })

                span.setAttribute('http.response.status_code', response.status)
                if (response.status >= FIRST_ERROR_STATUS)
                    span.setStatus({ code: SpanStatusCode.ERROR })

                return response
            } catch (error) {
                span.setAttribute('error.type', (error as Error).name)
                span.setStatus({ code: SpanStatusCode.ERROR })
                throw error
            } finally {
                span.end()
            }
        }
    )
