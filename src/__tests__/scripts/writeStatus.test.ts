import {
    buildDiedStatus,
    mergeHeartbeat,
    pushHeartbeat,
    pushStatus,
    validateRunStatus
} from '../../../scripts/monitor/writeStatus'

const validStatus = {
    schema: 1,
    routine: 'collector',
    profile: null,
    runId: '20261223T130200-collector',
    startedAt: '2026-12-23T13:02:00+02:00',
    finishedAt: '2026-12-23T13:14:41+02:00',
    outcome: 'partial',
    parts: [
        {
            repo: 'server',
            state: 'stopped',
            reason: 'merge-conflict',
            files: ['package.json', 'package-lock.json']
        },
        { repo: 'client', state: 'done' },
        { repo: 'chat', state: 'done' }
    ],
    ci: { server: 'success', client: 'failure', chat: 'success' },
    drafts: { written: [], cap: 3 },
    issuesOpened: [],
    releaseQueue: [{ pr: 'S#185', state: 'cleared' }],
    needsOwner: [{ kind: 'approve', ref: 'C#146' }]
}

const httpError = (code: number) => Object.assign(
    new Error('gh failed'),
    { stderr: `gh: Conflict (HTTP ${code})` }
)

describe('writeStatus', () => {
    describe('validateRunStatus', () => {
        it('accepts a full run status', () => {
            expect(validateRunStatus(validStatus)).toEqual(validStatus)
        })

        it.each([
            ['free text as a reason', { parts: [{ repo: 'server', state: 'stopped', reason: 'conflict in package.json' }] }],
            ['an unknown key', { note: 'x' }],
            ['a ref that is not an issue number', { issuesOpened: ['see log'] }],
            ['a path that leaves the repo', { parts: [{ repo: 'server', state: 'stopped', reason: 'other', files: ['../secrets.env'] }] }],
            ['an absolute path', { parts: [{ repo: 'server', state: 'stopped', reason: 'other', files: ['C:/Users/x/file'] }] }],
            ['a list over 20 items', { issuesOpened: Array.from({ length: 21 }, (_, index) => `S#${index + 1}`) }],
            ['a run id for another routine', { runId: '20261223T130200-fixer-server' }],
            ['a fixer status with no profile', { routine: 'fixer', runId: '20261223T130200-fixer-server' }]
        ])('rejects %s', (_label, change) => {
            expect(() => validateRunStatus({ ...validStatus, ...change })).toThrow()
        })
    })

    describe('buildDiedStatus', () => {
        it('records a run that ended without writing its status', () => {
            const status = buildDiedStatus(
                'fixer-client',
                '20261223T030000-fixer-client',
                124,
                '2026-12-23T03:00:00+02:00',
                new Date('2026-12-23T05:00:00Z')
            )

            expect(validateRunStatus(status)).toEqual(status)
            expect(status).toMatchObject({
                routine: 'fixer',
                profile: 'client',
                outcome: 'died',
                exitCode: 124,
                parts: []
            })
        })
    })

    describe('mergeHeartbeat', () => {
        const now = new Date('2026-12-23T12:00:00Z')

        it('adds a gate to an empty file', () => {
            expect(mergeHeartbeat(null, 'collector', false, now)).toEqual({
                schema: 1,
                gates: { collector: { lastCheck: now.toISOString(), woke: false } }
            })
        })

        it('skips a quiet check when the gate wrote less than 6 hours ago', () => {
            const current = {
                schema: 1,
                gates: { collector: { lastCheck: '2026-12-23T08:00:00.000Z', woke: false } }
            }

            expect(mergeHeartbeat(current, 'collector', false, now)).toBeNull()
        })

        it('writes when the gate woke a run, keeping the other gates', () => {
            const current = {
                schema: 1,
                gates: {
                    collector: { lastCheck: '2026-12-23T11:00:00.000Z', woke: false },
                    fixerServer: { lastCheck: '2026-12-23T10:00:00.000Z', woke: false }
                }
            }

            expect(mergeHeartbeat(current, 'collector', true, now)?.gates).toEqual({
                collector: { lastCheck: now.toISOString(), woke: true },
                fixerServer: { lastCheck: '2026-12-23T10:00:00.000Z', woke: false }
            })
        })
    })

    describe('pushStatus', () => {
        const contentsPath = 'repos/BarcDevs/Pulse--server/contents/status/collector.json'

        it('reads the current sha and writes to monitor/status', () => {
            const gh = jest.fn()
                .mockReturnValueOnce(JSON.stringify({ sha: 'abc' }))
                .mockReturnValueOnce('{}')

            pushStatus('collector', validStatus, gh)

            expect(gh).toHaveBeenNthCalledWith(1, ['api', `${contentsPath}?ref=monitor/status`])
            const [args, input] = gh.mock.calls[1]
            expect(args).toEqual(['api', '-X', 'PUT', contentsPath, '--input', '-'])
            const body = JSON.parse(input)
            expect(body).toMatchObject({ branch: 'monitor/status', sha: 'abc' })
            expect(JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'))).toEqual(validStatus)
        })

        it('creates the file when it does not exist yet', () => {
            const gh = jest.fn()
                .mockImplementationOnce(() => {
                    throw httpError(404)
                })
                .mockReturnValueOnce('{}')

            pushStatus('collector', validStatus, gh)

            expect(JSON.parse(gh.mock.calls[1][1]).sha).toBeUndefined()
        })

        it('re-reads the sha and writes again after a conflict', () => {
            const gh = jest.fn()
                .mockReturnValueOnce(JSON.stringify({ sha: 'old' }))
                .mockImplementationOnce(() => {
                    throw httpError(409)
                })
                .mockReturnValueOnce(JSON.stringify({ sha: 'new' }))
                .mockReturnValueOnce('{}')

            pushStatus('collector', validStatus, gh)

            expect(gh).toHaveBeenCalledTimes(4)
            expect(JSON.parse(gh.mock.calls[3][1]).sha).toBe('new')
        })

        it('gives up after three conflicts', () => {
            const gh = jest.fn((args: string[]) => {
                if (args.includes('PUT')) throw httpError(409)
                return JSON.stringify({ sha: 'x' })
            })

            expect(() => pushStatus('collector', validStatus, gh)).toThrow()
            expect(gh.mock.calls.filter(([args]) => args.includes('PUT'))).toHaveLength(3)
        })
    })
    describe('pushHeartbeat', () => {
        const toBase64 = (data: unknown) => Buffer.from(JSON.stringify(data)).toString('base64')

        // A small stand-in for the contents API: GET returns the stored file, PUT with a
        // stale sha answers 409. Another gate writes its entry right after the first read
        const fakeContentsApi = () => {
            let state = {
                sha: 'one',
                data: { schema: 1, gates: { collector: { lastCheck: '2026-12-23T14:10:47.883Z', woke: true } } } as Record<string, unknown>
            }
            let reads = 0
            const gh = jest.fn((args: string[], input?: string) => {
                if (args.includes('PUT')) {
                    const body = JSON.parse(input ?? '{}')
                    if (body.sha !== state.sha) throw Object.assign(new Error('gh failed'), { stderr: 'gh: Conflict (HTTP 409)' })
                    state = { sha: `${state.sha}+`, data: JSON.parse(Buffer.from(body.content, 'base64').toString('utf8')) }
                    return '{}'
                }
                const reply = JSON.stringify({ sha: state.sha, content: toBase64(state.data) })
                reads += 1
                if (reads === 1) {
                    state = {
                        sha: 'two',
                        data: {
                            schema: 1,
                            gates: {
                                ...(state.data.gates as Record<string, unknown>),
                                fixerClient: { lastCheck: '2026-12-23T15:00:08.521Z', woke: false }
                            }
                        }
                    }
                }
                return reply
            })
            return { gh, current: () => state.data }
        }

        it('keeps an entry another gate wrote between its read and its write', () => {
            const api = fakeContentsApi()

            pushHeartbeat('fixerServer', true, api.gh)

            expect(Object.keys((api.current().gates as Record<string, unknown>)).sort())
                .toEqual(['collector', 'fixerClient', 'fixerServer'])
        })
    })
})
