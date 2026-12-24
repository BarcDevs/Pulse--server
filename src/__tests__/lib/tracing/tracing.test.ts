import {
    context,
    propagation,
    SpanStatusCode,
    trace
} from '@opentelemetry/api'
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks'
import { W3CTraceContextPropagator } from '@opentelemetry/core'
import {
    InMemorySpanExporter,
    SimpleSpanProcessor,
    TracerProvider
} from '@opentelemetry/sdk-trace'

import {
    TRACES_ENDPOINT_ENV,
    TRACES_SAMPLE_RATIO_ENV
} from '../../../constants/tracing'
import { recordQuerySpan } from '../../../lib/tracing/recordQuerySpan'
import { scrubSpans } from '../../../lib/tracing/scrubSpans'
import { startTracingIfConfigured } from '../../../lib/tracing/startTracingIfConfigured'
import { tracedFetch } from '../../../lib/tracing/tracedFetch'

const exporter = new InMemorySpanExporter()
const tracer = () => trace.getTracer('test')

const inSpan = <T>(work: () => T): T =>
    tracer().startActiveSpan('parent', (span) => {
        try {
            return work()
        } finally {
            span.end()
        }
    })

const findSpan = (name: string) =>
    exporter.getFinishedSpans().find(span => span.name === name)

beforeAll(() => {
    context.setGlobalContextManager(
        new AsyncLocalStorageContextManager().enable()
    )
    propagation.setGlobalPropagator(new W3CTraceContextPropagator())
    trace.setGlobalTracerProvider(new TracerProvider({
        spanProcessors: [
            new SimpleSpanProcessor({ exporter: scrubSpans(exporter) })
        ]
    }))
})

beforeEach(() => exporter.reset())
afterEach(() => jest.restoreAllMocks())

describe('scrubSpans', () => {
    it('lets only the listed attributes out and no error text', () => {
        const span = tracer().startSpan('request', {
            attributes: {
                'http.request.method': 'GET',
                'url.full': 'http://core/x?token=secret',
                'url.query': 'token=secret',
                'user_agent.original': 'browser',
                'client.address': '1.2.3.4'
            }
        })
        span.recordException(new Error('secret in a message'))
        span.setStatus({ code: SpanStatusCode.ERROR, message: 'secret' })
        span.end()

        const sent = findSpan('request')

        expect(sent?.attributes).toEqual({ 'http.request.method': 'GET' })
        expect(sent?.events).toEqual([])
        expect(sent?.status).toEqual({ code: SpanStatusCode.ERROR })
        expect(sent?.spanContext()).toEqual(span.spanContext())
    })
})

describe('tracedFetch', () => {
    const mockFetch = (answer: Promise<Response>) =>
        jest.spyOn(globalThis, 'fetch').mockReturnValue(answer)

    const sentHeaders = (mock: jest.SpyInstance) =>
        mock.mock.calls[0][1].headers

    it('passes the trace on to our own services', async () => {
        const mock = mockFetch(Promise.resolve(new Response('ok')))

        await inSpan(() => tracedFetch(
            'http://core/verify?a=1',
            { method: 'POST', headers: { traceparent: 'from outside', a: 'b' } },
            { name: 'call', isInternal: true }
        ))

        const { traceId, spanId } = findSpan('call')!.spanContext()

        expect(sentHeaders(mock)).toEqual({
            a: 'b',
            traceparent: `00-${traceId}-${spanId}-01`
        })
    })

    it('does not send the trace id to other companies', async () => {
        const mock = mockFetch(Promise.resolve(new Response('ok')))

        await tracedFetch(
            'https://ai.example/generate',
            { headers: { key: 'x' } },
            { name: 'call', isInternal: false }
        )

        expect(sentHeaders(mock)).toEqual({ key: 'x' })
        expect(findSpan('call')?.attributes['server.address'])
            .toBe('ai.example')
    })

    it('marks a failed call and throws the same error', async () => {
        const failure = new TypeError('no connection')
        mockFetch(Promise.reject(failure))

        await expect(tracedFetch(
            'http://core',
            {},
            { name: 'call', isInternal: true }
        )).rejects.toBe(failure)

        expect(findSpan('call')?.status.code).toBe(SpanStatusCode.ERROR)
        expect(findSpan('call')?.attributes['error.type']).toBe('TypeError')
    })
})

describe('recordQuerySpan', () => {
    const query = {
        timestamp: new Date(),
        duration: 12,
        query: 'SELECT "public"."CheckIn"."id" FROM "public"."CheckIn" WHERE 1=1'
    }

    it('records the operation, the table and the time, under the request', () => {
        inSpan(() => recordQuerySpan(query))

        const span = findSpan('SELECT CheckIn')

        expect(span?.attributes).toEqual({
            'db.system.name': 'postgresql',
            'db.operation.name': 'SELECT',
            'db.collection.name': 'CheckIn'
        })
        expect(span?.duration[1]).toBeCloseTo(12_000_000, -5)
        expect(span?.parentSpanContext?.spanId)
            .toBe(findSpan('parent')?.spanContext().spanId)
    })

    it('skips a query outside a request', () => {
        recordQuerySpan(query)

        expect(exporter.getFinishedSpans()).toHaveLength(0)
    })
})

describe('startTracingIfConfigured', () => {
    const options = { serviceName: 'test', isPublicEntry: false }

    afterEach(() => {
        delete process.env[TRACES_ENDPOINT_ENV]
        delete process.env[TRACES_SAMPLE_RATIO_ENV]
    })

    it('does nothing without an address', () => {
        const before = process.listenerCount('beforeExit')

        startTracingIfConfigured(options)

        expect(process.listenerCount('beforeExit')).toBe(before)
    })

    it('refuses a sample ratio that is not between 0 and 1', () => {
        process.env[TRACES_ENDPOINT_ENV] = 'http://localhost:4318/v1/traces'
        process.env[TRACES_SAMPLE_RATIO_ENV] = '10'

        expect(() => startTracingIfConfigured(options))
            .toThrow('must be between 0 and 1')
    })
})
