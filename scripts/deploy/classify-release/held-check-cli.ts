import { execFileSync } from 'node:child_process'

import { classifySafely } from './classify'
import { type LabelEvent } from './clearance'
import { readRange } from './gitReader'
import { heldCheck } from './heldCheck'
import { type DeploymentRecord, pickLastDeployed } from './lastDeployed'

const requireEnv = (name: string): string => {
    const value = process.env[name]
    if (!value) throw new Error(`${name} is not set`)
    return value
}

const run = (args: string[]): string => execFileSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024
})

const gh = (path: string): unknown => JSON.parse(run([
    'api',
    '--paginate',
    '--slurp',
    path
]))

const ghOnce = (path: string): unknown => JSON.parse(run(['api', path]))

const lastDeployedSha = (repo: string): string => {
    const deployments = ghOnce(`repos/${repo}/deployments?environment=aws-production&per_page=30`) as {
        id: number
        sha: string
    }[]
    const records: DeploymentRecord[] = deployments.map(({ id, sha }) => ({
        sha,
        state: (ghOnce(`repos/${repo}/deployments/${id}/statuses?per_page=1`) as { state: string }[])[0]?.state ?? null
    }))
    const last = pickLastDeployed(records)
    if (!last) throw new Error('no successful aws-production deployment found')
    return last
}

// Fails closed: any error fails the check, so an API problem cannot let a held PR merge.
try {
    const repo = requireEnv('GITHUB_REPOSITORY')
    const number = requireEnv('PR_NUMBER')
    const [pull] = (gh(`repos/${repo}/pulls/${number}`) as {
        labels: { name: string }[]
        head: { sha: string }
        body: string | null
    }[])
    const [commit] = gh(`repos/${repo}/commits/${pull.head.sha}`) as { commit: { committer: { date: string } } }[]
    const events = (gh(`repos/${repo}/issues/${number}/events`) as LabelEvent[][]).flat()
    const comments = (gh(`repos/${repo}/issues/${number}/comments`) as { body: string }[][]).flat()
    // REPO_DIR is a checkout of the PR merge commit, the tree the deploy will classify. An error
    // inside classifySafely holds instead of throwing.
    const classification = classifySafely(() => ({
        ...readRange(
            requireEnv('REPO_DIR'),
            lastDeployedSha(repo),
            requireEnv('MERGE_SHA')
        ),
        prTexts: [pull.body ?? '', ...comments.map(({ body }) => body)]
    }))
    const result = heldCheck({
        labels: pull.labels.map(({ name }) => name),
        events,
        owner: requireEnv('OWNER_LOGIN'),
        headCommittedAt: commit.commit.committer.date,
        classification
    })
    console.info(result.reason)
    process.exitCode = result.pass ? 0 : 1
} catch (error) {
    console.error(`held release check failed closed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
}
