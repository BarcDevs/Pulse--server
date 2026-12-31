// A commit that changes behaviour must carry the PRD with it (GIT_RULES.md, "PRD stays current").
// Hook: node scripts/prdGate.mjs <commit message file>
// CI:   node scripts/prdGate.mjs --range <base>..<head>
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'

const PRD_PATH = 'docs/TECHNICAL_PRD.md'
const GATE_PATH = 'scripts/prdGate.mjs'
const EXEMPT_SUBJECT = /^(Merge |Revert "|fixup! |squash! )/
const BEHAVIOUR_SUBJECT = /^((feat|fix)(\([^)]*\))?!?|\w+(\([^)]*\))?!):/
const PRD_LINE = /^PRD: (none \(.*[^\s)].*\)|(?!none\b)\S.*)$/m

const git = (...args) => execFileSync(
    'git',
    args,
    { encoding: 'utf8' }
).trim()

const lines = (text) => text.split('\n').filter(Boolean)

const isMissingPrd = (message, files) => {
    const text = message.replace(/\r/g, '').replace(/^#.*$/gm, '').trim()
    const subject = text.split('\n')[0]
    if (EXEMPT_SUBJECT.test(subject)) return false
    const changesBehaviour = BEHAVIOUR_SUBJECT.test(subject)
        || /^BREAKING CHANGE:/m.test(text)
        || files.some((file) => file.startsWith('decisions/'))
    return changesBehaviour && !files.includes(PRD_PATH) && !PRD_LINE.test(text)
}

const hadGate = (sha) => spawnSync('git', ['cat-file', '-e', `${sha}^:${GATE_PATH}`]).status === 0

const missingInRange = (range) => lines(git(
    'rev-list',
    '--no-merges',
    range
))
    .filter(hadGate)
    .filter((sha) => isMissingPrd(
        git(
            'log',
            '-1',
            '--format=%B',
            sha
        ),
        lines(git(
            'diff-tree',
            '--no-commit-id',
            '--name-only',
            '-r',
            '--root',
            sha
        ))
    ))
    .map((sha) => git(
        'log',
        '-1',
        '--format=%h %s',
        sha
    ))

const missingInCommit = (messageFile) => {
    // The post-commit version bump amends a commit that already passed
    if (process.env.SKIP_VERSION_BUMP) return []
    const message = readFileSync(messageFile, 'utf8')
    const files = lines(git(
        'diff',
        '--cached',
        '--name-only'
    ))
    return isMissingPrd(message, files) ? [message.split('\n')[0]] : []
}

const [first, second] = process.argv.slice(2)
const missing = first === '--range' ? missingInRange(second) : missingInCommit(first)

if (missing.length) {
    process.stderr.write([
        'PRD gate: behaviour changed and the PRD is not accounted for:',
        ...missing.map((subject) => `  ${subject}`),
        `Stage ${PRD_PATH}, or add one of these lines to the commit message:`,
        '  PRD: <section, or the pulse--server commit that updated it>',
        '  PRD: none (<reason>)',
        ''
    ].join('\n'))
    process.exit(1)
}
