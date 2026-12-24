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

    describe('gap_passed', () => {
        // An hourly wake lands a few seconds early or late; flooring to whole hours
        // turned a 3 hour gap into 4
        it('counts a gap a few seconds short of the hours as passed', () => {
            const file = stamp('last-wake.txt', 3 * hourInMs - 10 * secondInMs)

            expect(runLib(`gap_passed "${file}" 3`).status).toBe(0)
        })

        it('holds when the gap is clearly shorter', () => {
            const file = stamp('last-wake.txt', 2 * hourInMs + 50 * minuteInMs)

            expect(runLib(`gap_passed "${file}" 3`).status).toBe(1)
        })

        it('counts a missing stamp as passed', () => {
            expect(runLib(`gap_passed "${toPosix(path.join(dir, 'none.txt'))}" 3`).status).toBe(0)
        })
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

    describe('latest_ci_run', () => {
        // A fake gh that answers `gh run list` with canned runs (newest first) and
        // applies the real --jq filter with jq
        const fakeGh = (runs: object[]): Record<string, string> => {
            const bin = path.join(dir, 'bin')
            fs.mkdirSync(bin)
            fs.writeFileSync(path.join(dir, 'runs.json'), JSON.stringify(runs))
            fs.writeFileSync(path.join(bin, 'gh'), [
                '#!/bin/bash',
                'filter=""',
                'while [ $# -gt 0 ]; do [ "$1" = "--jq" ] && filter="$2"; shift; done',
                `jq -r "$filter" "${toPosix(path.join(dir, 'runs.json'))}"`
            ].join('\n'), { mode: 0o755 })
            return { PATH: `${toPosix(bin)}:${process.env.PATH ?? ''}` }
        }

        it('skips a failed held release check, which only waits for ship-ok', () => {
            const env = fakeGh([
                { databaseId: 3, conclusion: 'failure', name: 'Held release check' },
                { databaseId: 2, conclusion: 'success', name: 'CI' }
            ])

            expect(runLib('latest_ci_run BarcDevs/Pulse--server development', env).stdout.trim()).toBe('2 success')
        })

        it('still reports a real CI failure', () => {
            const env = fakeGh([
                { databaseId: 5, conclusion: 'failure', name: 'CI' },
                { databaseId: 4, conclusion: 'failure', name: 'Held release check' }
            ])

            expect(runLib('latest_ci_run BarcDevs/Pulse--server development', env).stdout.trim()).toBe('5 failure')
        })
    })

    describe('the gates', () => {
        it.each(gatePaths)('%s uses the shared helpers, not a whole-hour floor', (gatePath) => {
            const text = fs.readFileSync(gatePath, 'utf8')

            expect(text).toContain('gate-lib.sh')
            expect(text).not.toMatch(/\/ 3600/)
        })

        // An error answer such as 401 parsed as zero tickets, so a broken reader looked quiet
        it('collect-gate.sh treats an error answer from the ticket reader as a failed call', () => {
            const text = fs.readFileSync(gatePaths[0], 'utf8')
            const feedbackCall = text.slice(text.indexOf('check_feedback()'), text.indexOf('# --- 4.'))

            expect(feedbackCall).toMatch(/curl -sS --fail /)
        })
    })
})
