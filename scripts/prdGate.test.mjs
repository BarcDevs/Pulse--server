import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
    mkdirSync,
    mkdtempSync,
    rmSync,
    writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const gate = join(dirname(fileURLToPath(import.meta.url)), 'prdGate.mjs')

const createRepo = () => {
    const dir = mkdtempSync(join(tmpdir(), 'prd-gate-'))
    const git = (...args) => execFileSync(
        'git',
        args,
        { cwd: dir, encoding: 'utf8' }
    ).trim()
    const write = (path, text = 'x') => {
        mkdirSync(dirname(join(dir, path)), { recursive: true })
        writeFileSync(join(dir, path), text)
        git('add', path)
    }
    const commit = (message) => {
        git('commit', '-q', '-m', message)
        return git('rev-parse', 'HEAD')
    }
    const run = (args, env = {}) => spawnSync('node', [gate, ...args], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, SKIP_VERSION_BUMP: '', ...env }
    })
    const check = (message, env) => {
        writeFileSync(join(dir, '.git', 'MSG'), message)
        return run([join('.git', 'MSG')], env).status
    }
    git('init', '-q', '-b', 'main')
    git('config', 'user.email', 'test@example.com')
    git('config', 'user.name', 'test')
    git('config', 'core.hooksPath', 'none')
    const remove = () => rmSync(dir, { recursive: true, force: true })
    return { write, commit, check, run, git, remove }
}

const withRepo = (body) => () => {
    const repo = createRepo()
    try {
        body(repo)
    } finally {
        repo.remove()
    }
}

test('blocks behaviour commits without a PRD line', withRepo((repo) => {
    repo.write('src/a.ts')
    for (const message of ['feat: a', 'fix(auth): a', 'refactor!: a', 'chore: a\n\nBREAKING CHANGE: b'])
        assert.equal(repo.check(message), 1, message)
}))

test('allows commits that do not change behaviour', withRepo((repo) => {
    repo.write('src/a.ts')
    for (const message of ['docs: a', 'chore: a', 'refactor: a', 'test: a', 'Merge branch \'x\'', 'fixup! feat: a'])
        assert.equal(repo.check(message), 0, message)
}))

test('accepts a PRD line with a section or a reason', withRepo((repo) => {
    repo.write('src/a.ts')
    assert.equal(repo.check('feat: a\n\nPRD: Check-In Endpoints'), 0)
    assert.equal(repo.check('fix: a\n\nPRD: none (typo in a log)'), 0)
}))

test('rejects an empty PRD line, "none" without a reason and a commented line', withRepo((repo) => {
    repo.write('src/a.ts')
    assert.equal(repo.check('feat: a\n\nPRD: '), 1)
    assert.equal(repo.check('feat: a\n\nPRD: none'), 1)
    assert.equal(repo.check('feat: a\n\nPRD: none ()'), 1)
    assert.equal(repo.check('feat: a\n# PRD: Check-In'), 1)
}))

test('accepts a staged PRD', withRepo((repo) => {
    repo.write('docs/TECHNICAL_PRD.md')
    assert.equal(repo.check('feat: a'), 0)
}))

test('blocks a decision record of any commit type', withRepo((repo) => {
    repo.write('decisions/index.md')
    assert.equal(repo.check('docs: a'), 1)
}))

test('skips the version bump amend', withRepo((repo) => {
    repo.write('package.json', '{}')
    assert.equal(repo.check('feat: a', { SKIP_VERSION_BUMP: '1' }), 0)
}))

test('range mode checks only commits made after the gate was added', withRepo((repo) => {
    repo.write('a')
    const base = repo.commit('feat: before the gate')
    repo.write('scripts/prdGate.mjs')
    repo.commit('chore: add the gate')
    assert.equal(repo.run(['--range', `${base}..HEAD`]).status, 0)
    repo.write('b')
    repo.commit('feat: after the gate')
    const result = repo.run(['--range', `${base}..HEAD`])
    assert.equal(result.status, 1)
    assert.match(result.stderr, /after the gate/)
    assert.doesNotMatch(result.stderr, /before the gate/)
}))

test('asks for the README in a repo that has one', withRepo((repo) => {
    repo.write('README.md')
    repo.commit('chore: readme')
    repo.write('src/a.ts')
    assert.equal(repo.check('feat: a\n\nPRD: Chat'), 1)
    assert.equal(repo.check('feat: a\n\nPRD: Chat\nREADME: none'), 1)
    assert.equal(repo.check('feat: a\n\nPRD: Chat\nREADME: none (internal)'), 0)
    assert.equal(repo.check('feat: a\n\nPRD: Chat\nREADME: API'), 0)
    repo.write('README.md', 'changed')
    assert.equal(repo.check('feat: a\n\nPRD: Chat'), 0)
}))

test('a decision record alone does not ask for the README', withRepo((repo) => {
    repo.write('README.md')
    repo.commit('chore: readme')
    repo.write('decisions/index.md')
    assert.equal(repo.check('docs: a\n\nPRD: none (record)'), 0)
}))
