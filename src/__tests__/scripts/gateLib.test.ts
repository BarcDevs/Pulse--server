import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

import { bashPath } from './fixtures/bashPath'

const toPosix = (value: string): string => value.split(path.sep).join('/')

const libPath = toPosix(path.resolve(__dirname, '../../../scripts/monitor/gate-lib.sh'))
const gatePaths = ['collect-gate.sh', 'fixer-gate.sh']
    .map(name => path.resolve(__dirname, '../../../scripts/monitor', name))

const runLib = (command: string, env: Record<string, string> = {}) => spawnSync(
    bashPath(),
    ['-c', `source "${libPath}"; ${command}`],
    {
        encoding: 'utf8',
        env: { ...process.env, ...env }
    }
)

const secondInMs = 1000
const minuteInMs = 60 * secondInMs
const hourInMs = 60 * minuteInMs

describe('gate-lib.sh', () => {
    let dir: string

    // A stamp file whose modification time lies the given time in the past
    const stamp = (name: string, ageMs: number): string => {
        const file = path.join(dir, name)
        fs.writeFileSync(file, '')
        const when = new Date(Date.now() - ageMs)
        fs.utimesSync(file, when, when)
        return toPosix(file)
    }

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-lib-'))
    })

    afterEach(() => {
        fs.rmSync(dir, { recursive: true, force: true })
    })

    describe('beat_due', () => {
        it('is due at the next hourly check', () => {
            const file = stamp('last-beat.txt', hourInMs - 10 * secondInMs)

            expect(runLib(`beat_due "${file}"`).status).toBe(0)
        })

        it('is not due twice in the same check', () => {
            const file = stamp('last-beat.txt', 5 * minuteInMs)

            expect(runLib(`beat_due "${file}"`).status).toBe(1)
        })
    })

    describe('the gates', () => {
        // An error answer such as 401 parsed as zero tickets, so a broken reader looked quiet
        it('collect-gate.sh treats an error answer from the ticket reader as a failed call', () => {
            const text = fs.readFileSync(gatePaths[0], 'utf8')
            const feedbackCall = text.slice(text.indexOf('check_feedback()'), text.indexOf('# --- 4.'))

            expect(feedbackCall).toMatch(/curl -sS --fail /)
        })
    })
})
