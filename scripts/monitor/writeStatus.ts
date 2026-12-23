import { execFileSync } from 'child_process'
import fs from 'fs'
import { z } from 'zod'

// Writes a routine run's status to the orphan branch monitor/status of the
// public Pulse--server repo, through the GitHub contents API, as the bot (the
// caller sets GH_CONFIG_DIR). No checkout is touched. The repo is public, so
// the strict schema allows only enums, issue refs (S#185) and repo-relative
// paths: a file with anything else is rejected before it is sent.
//
// Usage:
//   tsx scripts/monitor/writeStatus.ts run <name> <file>
//       validate the run's status file and push it
//   tsx scripts/monitor/writeStatus.ts check-run <name> <runId> <exitCode> <startedAt> <file>
//       gate, after a run exits: when <file> is missing or holds another runId,
//       the run died before writing, so push a `died` status for it
//   tsx scripts/monitor/writeStatus.ts heartbeat <gate> <woke: true|false>
//       gate, every check: update status/gates.json when this gate's entry is
//       older than 6 hours, or the gate woke a run
// <name> is collector, fixer-server or fixer-client; <gate> is collector,
// fixerServer or fixerClient. Exit code 1 on a rejected file or a failed push.

const REPO = 'BarcDevs/Pulse--server'
const BRANCH = 'monitor/status'
const STATUS_DIR = 'status'
const MAX_PUT_ATTEMPTS = 3
const HEARTBEAT_GAP_MS = 6 * 60 * 60 * 1000
const MAX_LIST_LENGTH = 20

const RUN_NAMES = ['collector', 'fixer-server', 'fixer-client'] as const
const GATE_NAMES = ['collector', 'fixerServer', 'fixerClient'] as const

type RunName = (typeof RUN_NAMES)[number]
type GateName = (typeof GATE_NAMES)[number]
type Gh = (args: string[], input?: string) => string

const ref = z.string().regex(/^[SCH]#\d{1,6}$/)
const refList = z.array(ref).max(MAX_LIST_LENGTH)
const repoPath = z.string()
    .regex(/^[\w.-][\w./-]{0,99}$/)
    .refine(value => !value.includes('..'))
const timestamp = z.iso.datetime({ offset: true })
const ciState = z.enum(['success', 'failure', 'pending', 'none'])

const toRunName = (routine: string, profile: string | null): string =>
    routine === 'collector' ? 'collector' : `fixer-${profile ?? 'none'}`

const runStatusSchema = z.strictObject({
    schema: z.literal(1),
    routine: z.enum(['collector', 'fixer']),
    profile: z.enum(['server', 'client']).nullable(),
    runId: z.string().regex(/^\d{8}T\d{6}-(collector|fixer-server|fixer-client)$/),
    startedAt: timestamp,
    finishedAt: timestamp,
    outcome: z.enum(['ok', 'partial', 'stopped', 'died']),
    exitCode: z.number().int().min(0).max(255).optional(),
    parts: z.array(z.strictObject({
        repo: z.enum(['server', 'client', 'chat']),
        state: z.enum(['done', 'stopped', 'skipped']),
        reason: z.enum([
            'merge-conflict',
            'lock-held',
            'dirty-tree',
            'ci-red',
            'not-bot',
            'source-error',
            'tool-error',
            'limit-hit',
            'other'
        ]).optional(),
        files: z.array(repoPath).max(10).optional()
    })).max(3),
    ci: z.strictObject({
        server: ciState.optional(),
        client: ciState.optional(),
        chat: ciState.optional()
    }).optional(),
    drafts: z.strictObject({
        written: refList,
        cap: z.number().int().min(0).max(10)
    }).optional(),
    issuesOpened: refList.optional(),
    plansPublished: refList.optional(),
    fixesMerged: refList.optional(),
    fixesFailed: refList.optional(),
    releaseQueue: z.array(z.strictObject({
        pr: ref,
        state: z.enum(['cleared', 'waiting', 'merged', 'blocked'])
    })).max(MAX_LIST_LENGTH).optional(),
    needsOwner: z.array(z.strictObject({
        kind: z.enum([
            'approve',
            'answer',
            'ship-ok',
            'deploy-approval',
            'push-waiting',
            'needs-human'
        ]),
        ref
    })).max(MAX_LIST_LENGTH).optional()
}).refine(
    status => status.runId.endsWith(`-${toRunName(status.routine, status.profile)}`),
    { message: 'runId does not match routine and profile' }
)

const gateEntry = z.strictObject({
    lastCheck: timestamp,
    woke: z.boolean()
})

const gatesSchema = z.strictObject({
    schema: z.literal(1),
    gates: z.strictObject({
        collector: gateEntry.optional(),
        fixerServer: gateEntry.optional(),
        fixerClient: gateEntry.optional()
    })
})

type RunStatus = z.infer<typeof runStatusSchema>
type GatesStatus = z.infer<typeof gatesSchema>

const validateRunStatus = (raw: unknown): RunStatus => runStatusSchema.parse(raw)

const buildDiedStatus = (
    name: RunName,
    runId: string,
    exitCode: number,
    startedAt: string,
    now: Date = new Date()
): RunStatus => validateRunStatus({
    schema: 1,
    routine: name === 'collector' ? 'collector' : 'fixer',
    profile: name === 'collector' ? null : name.replace('fixer-', ''),
    runId,
    startedAt,
    finishedAt: now.toISOString(),
    outcome: 'died',
    exitCode,
    parts: []
})

const mergeHeartbeat = (
    current: unknown,
    gate: GateName,
    woke: boolean,
    now: Date = new Date()
): GatesStatus | null => {
    const gates = current ? gatesSchema.parse(current).gates : {}
    const previous = gates[gate]
    const isRecent = previous
        && now.getTime() - new Date(previous.lastCheck).getTime() < HEARTBEAT_GAP_MS

    if (isRecent && !woke) return null

    return {
        schema: 1,
        gates: {
            ...gates,
            [gate]: { lastCheck: now.toISOString(), woke }
        }
    }
}

const runGh: Gh = (args, input) => execFileSync(
    'gh',
    args,
    {
        encoding: 'utf8',
        input,
        stdio: ['pipe', 'pipe', 'pipe']
    }
)

const isHttpError = (error: unknown, code: number): boolean =>
    String((error as { stderr?: unknown }).stderr ?? '').includes(`HTTP ${code}`)

const contentsPath = (fileName: string) =>
    `repos/${REPO}/contents/${STATUS_DIR}/${fileName}`

// The file's current sha and content, or null when it does not exist yet
const readFile = (fileName: string, gh: Gh): { sha: string, content: string } | null => {
    try {
        const { sha, content } = JSON.parse(gh(['api', `${contentsPath(fileName)}?ref=${BRANCH}`])) as {
            sha: string
            content?: string
        }
        return { sha, content: Buffer.from(content ?? '', 'base64').toString('utf8') }
    } catch (error) {
        if (isHttpError(error, 404)) return null
        throw error
    }
}

const putFile = (
    fileName: string,
    data: unknown,
    gh: Gh,
    message: string,
    sha: string | undefined
): void => {
    const body = {
        message,
        content: Buffer.from(`${JSON.stringify(
            data,
            null,
            2
        )}\n`).toString('base64'),
        branch: BRANCH,
        ...(sha ? { sha } : {})
    }
    gh(['api', '-X', 'PUT', contentsPath(fileName), '--input', '-'], JSON.stringify(body))
}

// Reads the file, builds the new content from what it just read and writes it with
// that read's sha, as one attempt. A 409 means another writer got in between, so the
// next attempt reads again and builds again from the newer file. build returns null
// when nothing needs writing
const updateFile = (
    fileName: string,
    build: (current: string | null) => unknown,
    gh: Gh,
    label: string
): void => {
    for (let attempt = 1; attempt <= MAX_PUT_ATTEMPTS; attempt++) {
        const current = readFile(fileName, gh)
        const data = build(current ? current.content : null)
        if (data === null) return
        try {
            putFile(
                fileName,
                data,
                gh,
                `status: ${fileName} ${label}`,
                current?.sha
            )
            return
        } catch (error) {
            if (!isHttpError(error, 409) || attempt === MAX_PUT_ATTEMPTS) throw error
        }
    }
}

const pushStatus = (
    name: RunName,
    raw: unknown,
    gh: Gh = runGh
): void => {
    const status = validateRunStatus(raw)
    updateFile(
        `${name}.json`,
        () => status,
        gh,
        status.runId
    )
}

const pushHeartbeat = (
    gate: GateName,
    woke: boolean,
    gh: Gh = runGh
): void => updateFile(
    'gates.json',
    (current) => mergeHeartbeat(
        current ? JSON.parse(current) : null,
        gate,
        woke
    ),
    gh,
    gate
)

const readRunId = (file: string): string | null => {
    try {
        return (JSON.parse(fs.readFileSync(file, 'utf8')) as { runId?: string }).runId ?? null
    } catch {
        return null
    }
}

const isRunName = (value: string): value is RunName => (RUN_NAMES as readonly string[]).includes(value)
const isGateName = (value: string): value is GateName => (GATE_NAMES as readonly string[]).includes(value)

const main = () => {
    const [command, ...args] = process.argv.slice(2)
    try {
        if (command === 'run' && isRunName(args[0]) && args[1]) {
            pushStatus(args[0], JSON.parse(fs.readFileSync(args[1], 'utf8')))
        } else if (command === 'check-run' && isRunName(args[0]) && args.length === 5) {
            const [name, runId, exitCode, startedAt, file] = args
            if (readRunId(file) !== runId) {
                pushStatus(name, buildDiedStatus(
                    name as RunName,
                    runId,
                    Number(exitCode),
                    startedAt
                ))
            }
        } else if (command === 'heartbeat' && isGateName(args[0]) && ['true', 'false'].includes(args[1])) {
            pushHeartbeat(args[0], args[1] === 'true')
        } else {
            console.error('Usage: writeStatus.ts run <name> <file> | check-run <name> <runId> <exitCode> <startedAt> <file> | heartbeat <gate> <true|false>')
            process.exitCode = 1
        }
    } catch {
        // No error text: a zod or gh message could quote the rejected value
        console.error(`writeStatus ${command ?? ''} failed`)
        process.exitCode = 1
    }
}

if (require.main === module) {
    main()
}

export { buildDiedStatus, mergeHeartbeat, pushHeartbeat, pushStatus, validateRunStatus }
