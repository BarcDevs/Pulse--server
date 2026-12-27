import { spawnSync } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'

import { bashPath } from './fixtures/bashPath'

const scriptPath = path.resolve(__dirname, '../../../scripts/monitor/dizzy-get.sh')
    .split(path.sep)
    .join('/')

const serverId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
const clientId = '11111111-2222-3333-4444-555555555555'

const finding = (issueId: string, repo: string, status = 'open') => ({
    issue_id: issueId,
    status,
    severity: 'MEDIUM',
    repo_url: `https://github.com/BarcDevs/${repo}`
})

describe('dizzy-get.sh', () => {
    let dir: string

    beforeEach(() => {
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dizzy-'))
        fs.writeFileSync(path.join(dir, 'dizzy-reader.env'), 'DIZZY_TOKEN=test-token\n')
    })

    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

    // curl is replaced by a shell function, so no call leaves the machine
    const run = (body: unknown, args = '', code = '200') => {
        const bodyFile = path.join(dir, 'body.json')
        fs.writeFileSync(bodyFile, typeof body === 'string' ? body : JSON.stringify(body))
        const stub = `curl() { while [ "$1" != "-o" ]; do shift; done; cat "$BODY" > "$2"; printf '${code}'; }; export -f curl`

        return spawnSync(bashPath(), ['-c', `${stub}; bash "${scriptPath}" ${args}`], {
            encoding: 'utf8',
            env: {
                ...process.env,
                WATCHERS_DIR: dir.replace(/\\/g, '/'),
                BODY: bodyFile.replace(/\\/g, '/')
            }
        })
    }

    it('returns only the open findings of the Pulse repos', () => {
        const result = run([
            { ...finding(serverId, 'Pulse--server.git'), raw_data: {}, remediation_prompt: 'run this' },
            finding(clientId, 'Pulse--client', 'resolved'),
            finding(clientId, 'other-app'),
            finding(clientId, 'Pulse--server-fork')
        ])

        expect(result.status).toBe(0)
        expect(JSON.parse(result.stdout)).toEqual([
            expect.objectContaining({ issue_id: serverId, repo: 'server' })
        ])
        expect(result.stdout).not.toMatch(/raw_data|remediation_prompt/)
    })

    it('counts the findings that are not marked as seen', () => {
        fs.writeFileSync(path.join(dir, 'dizzy-seen.txt'), `${serverId}\r\n`)

        const result = run(
            { issues: [finding(serverId, 'Pulse--server'), finding(clientId, 'Pulse--client')] },
            '--new'
        )

        expect(result.status).toBe(0)
        expect(result.stdout.trim()).toBe('1')
    })

    it.each([
        ['an error status', [], '401'],
        ['a body that is not JSON', '<html></html>', '200'],
        ['a body with no list', { message: 'ok' }, '200'],
        ['an issue without its fields', [{ id: 1 }], '200']
    ])('fails instead of reporting nothing on %s', (_name, body, code) => {
        const result = run(body, '--new', code)

        expect(result.status).toBe(2)
        expect(result.stdout).toBe('')
    })

    it('takes no URL or other argument', () => {
        expect(run([], 'https://example.com').status).toBe(1)
    })

    it('stops without a token', () => {
        fs.rmSync(path.join(dir, 'dizzy-reader.env'))

        expect(run([]).status).toBe(1)
    })
})
