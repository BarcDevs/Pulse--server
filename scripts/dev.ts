/**
 * Runs the dev server, the DB keepalive ping loop and the Python chat service
 * (../pulse--chat) together, so they start/stop with the dev session rather
 * than running unattended. The chat service is skipped, with a note, when its
 * checkout or virtualenv is missing.
 */
import type { ChildProcess } from 'child_process'
import {
    spawn,
    spawnSync
} from 'child_process'
import { existsSync } from 'fs'
import { join } from 'path'

const CHAT_DIR = join(
    __dirname,
    '..',
    '..',
    'pulse--chat'
)
const CHAT_PORT = '8081'
const CHAT_COMPOSE_FILE = 'docker-compose.dev.yml'

const isWindows = process.platform === 'win32'
// Started as "python -m uvicorn": Device Guard blocks the uvicorn.exe launcher on Windows
const chatPython = join(
    CHAT_DIR,
    '.venv',
    isWindows ? 'Scripts' : 'bin',
    isWindows ? 'python.exe' : 'python'
)

const procs: ChildProcess[] = [
    spawn(
        'npm',
        ['run', 'start:dev'],
        { stdio: 'inherit', shell: true }
    ),
    spawn(
        'npm',
        ['run', 'db:keepalive'],
        { stdio: 'inherit', shell: true }
    )
]

const startChatService = (): void => {
    if (!existsSync(chatPython)) {
        process.stderr.write(
            `chat service skipped: ${chatPython} not found (run "uv sync" in ${CHAT_DIR})\n`
        )

        return
    }

    // Postgres and Redis for the chat service; a failure here is not fatal
    const compose = spawnSync(
        'docker',
        ['compose', '-f', CHAT_COMPOSE_FILE, 'up', '-d', '--wait'],
        { cwd: CHAT_DIR, stdio: 'inherit', shell: true }
    )

    if (compose.status !== 0) {
        process.stderr.write(
            'chat service: docker compose up failed, is Docker running?\n'
        )
    }

    procs.push(spawn(
        `"${chatPython}"`,
        [
            '-m',
            'uvicorn',
            'app.main:app',
            '--reload',
            '--port',
            CHAT_PORT
        ],
        { cwd: CHAT_DIR, stdio: 'inherit', shell: true }
    ))
}

startChatService()

const shutdown = (): void => {
    for (const proc of procs) {
        if (!proc.killed) proc.kill()
    }
    // eslint-disable-next-line no-process-exit
    process.exit(0)
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)

for (const proc of procs) {
    proc.on('exit', (code) => {
        if (code !== 0) shutdown()
    })
}
