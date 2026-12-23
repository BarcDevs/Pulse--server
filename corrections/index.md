# Corrections — index

**Why this file exists:** corrections and confirmed preferences given to Claude during sessions in
this repo — Claude's mistakes and the user's corrections to Claude's behavior/claims. Not
app-generated user feedback (see `pulse--resources/user-feedbacks/` for that, out of scope for
this log).

⚠️ **Load on demand.** This is a log of past mistakes, grouped by topic so a session only opens
the one file it actually needs, not every dated entry ever written. Full spec:
`~/Claude/work/projects/RULES.md`.

## Repo Conventions — [[corrections/repo-conventions]]
Standing rules about how to work in this repo — file cleanup, config vs. src/config, destructive Prisma commands.

| Date | Entry |
|---|---|
| 10/08/2026 | Delete temp/generated files immediately after they've served their purpose |
| 10/08/2026 | `config/` (env system) vs. `src/config/` (app-level constants) are different things |
| 10/08/2026 | Never run `prisma migrate reset` without explicit user confirmation |
| 18/09/2026 | Don't push a branch or open a PR after a fix unless explicitly asked |
| 26/09/2026 | Every separate piece of work gets its own branch - check `git branch --show-current` first, create one before the first commit |
| 28/09/2026 | Merge and close worktrees when done - `git cherry` to verify merged, then `worktree remove` + `branch -d` |
| 29/09/2026 | Worktrees only when another session is busy in the same repo; otherwise a branch in the main checkout |
| 29/09/2026 | Hand work to the active collaborator session, not one picked by name; a "queued" send is not a confirmed hand-off |
| 29/09/2026 | Verify who owns commits (Claude-Session trailer) before routing a report; if no owner is provable, apply the fallback and fix it |
| 29/09/2026 | Only `development` → `main` goes through a PR; feature branch → `development` is a direct merge, no PR |
| 30/09/2026 | A new migration isn't done until it's applied to the dev DB (local Docker Postgres; `prisma migrate deploy`, then `migrate status` clean) |
| 02/10/2026 | DB changes: check RDS constraints first (roles, deploy gate, instance size); the local dev DB is only the test bed |
| 02/10/2026 | "tell client" is a role, not a session: ask which session even if only one name matches (repeat of 29/09) |
| 09/10/2026 | Run the full gate (typecheck, lint, unit, integration after merges) before pushing, not just typecheck |
| 09/10/2026 | `git worktree remove` left the main checkout's `node_modules` empty - check for a junction first, verify `node_modules` after |
| 10/10/2026 | Told sessions to remove worktree junctions with `cmd /c rmdir`, which Git Bash mangles; the main `node_modules` was emptied again (verify the link is gone first) |
| 10/10/2026 | Chained `git worktree remove` after junction `rmdir` calls that had errored; `node_modules` emptied a third time (separate step, verify link gone) |
| 09/10/2026 | "open pr" = open the PR and merge it if CI is green (deploy still needs the user's approval click) |
| 11/10/2026 | Scaling follow-ups go in `scaling-todo.md`, not `TODO.md` |
| 13/10/2026 | Started designing a scaling-phase feature from a leftover section in `TODO.md`; those entries belong in `scaling-todo.md` (repeat of 11/10) |
| 11/10/2026 | "Deploy" = open the PR to `main` and merge it when CI is green, without asking again |
| 20/10/2026 | Reply in English even when the user writes in Hebrew |
| 09/12/2026 | Remove every leftover when a model or provider leaves prod |

## Infra Facts — [[corrections/infra-facts]]
Stale/wrong claims about current infrastructure, corrected against what's actually running post-AWS-migration.

| Date | Entry |
|---|---|
| 10/08/2026 | CI/CD pushes images to ECR, not S3 |
| 10/08/2026 | Client is deployed on its own EC2+Docker instance, not S3+CloudFront |
| 13/10/2026 | Pointed a local client at API `v1` from the example env; the server in use is `v2` (read the server `.env`, not defaults or examples) |
| 10/08/2026 | Domain DNS is Cloudflare, not Route53 |
| 17/12/2026 | Local dev DB is Docker Postgres, not Neon (Neon is staging only); local app never runs against RDS (supersedes the archived 18/09 entry) |

## Code Quality — [[corrections/code-quality]]
Implementation habits corrected mid-session — reaching for an existing utility instead of reinventing it.

| Date | Entry |
|---|---|
| 10/08/2026 | Use existing time-constants (`*InMs`) instead of hardcoding ms math |
| 27/09/2026 | Used a Python heredoc to edit a doc file right after logging the same mistake in a sibling repo |
| 02/11/2026 | Reuse existing endpoints before creating new ones |

## Claims & Verification — [[corrections/claims-and-verification]]
A claim stated to the user (cost, status) without actually checking/verifying it first.

| Date | Entry |
|---|---|
| 02/09/2026 | Told the user AWS cost would be "nearly free" without checking combined infra cost across both EC2 instances |
| 07/09/2026 | Marked a bug "Fixed"/resolved before deploying or actually testing the fix |
| 18/09/2026 | Claimed a Firefox-only font fix "fixed" it despite having no way to test Firefox (Chrome-only browser automation) |
| 24/09/2026 | Told the user to restore a form field to its old value without asking what it represented (marketing spend was the mistake, not the fix) |
| 26/09/2026 | Called the VPC charge a "NAT Gateway" without checking usage types (it is public IPv4 addresses; no NAT exists) |
| 26/09/2026 | Planned an Elastic IP on the server without reading the topology (domain → client public IP; client → server private IP baked at build) |
| 10/10/2026 | Credited the monitor agent to the owner and dated it today without checking git history |
| 29/09/2026 | Model Selection in CLAUDE.md said Haiku for sub-agents (stale); Sonnet default, Opus via /opusplan |
| 18/10/2026 | Added a separate `task` path for the owner's issues instead of treating every issue the same |
| 20/10/2026 | Wrote the fix before the regression test; tests come first, seen failing, then the fix |
| 20/10/2026 | Asked before pushing `development` although the fixer routine's ship step already does it |
| 20/10/2026 | Edited files with ad-hoc Node scripts (silent no-op replaces, blocked run); use the Edit tool |
| 15/11/2026 | "Test it" on a plan claim meant docs, not builds |

## Dev Workflow — [[corrections/dev-workflow]]
Auto-recorded corrections.

| Date | Entry |
|---|---|
| 27/10/2026 | Check issue labels before advising on unmerged issue branches |
| 28/10/2026 | Watcher asks mid-fix design questions in an artifact, not needs-human |
| 28/10/2026 | Commit type chosen mechanically as feat, bumping minor |
| 19/11/2026 | Commit finished work before starting the next change |
| 30/11/2026 | A held release needs a manual Deploy re-run; `ship-ok` alone does not deploy |
| 30/11/2026 | graphify is local-only; do not run `graphify update` in cloud sessions |
| 01/12/2026 | Merged a held release before it was cleared, again; run the PR phase, label `needs-review`, wait for `ship-ok` |
| 01/12/2026 | Commit leftover changes when told to; never offer to reset them |
| 03/12/2026 | Client session hands server and chat work to their sessions |
| 23/12/2026 | A fix with an agreed decision goes as a plan page + `approved`, never `small-fix` (the fixer ignores issue text) |

## Working Style — [[corrections/working-style]]
Auto-recorded corrections.

| Date | Entry |
|---|---|
| 27/10/2026 | Check issue labels before judging branch merge readiness |
| 03/12/2026 | Server-side fixes go to the server session, never done by the client session |

## Api Design — [[corrections/api-design]]
Auto-recorded corrections.

| Date | Entry |
|---|---|
| 02/11/2026 | Don't add a new endpoint when an existing flow can be reused |

## Feature Design — [[corrections/feature-design]]
Auto-recorded corrections.

| Date | Entry |
|---|---|
| 08/11/2026 | Launch-funnel links must use the /start page, not the root |

## Claude Behavior — [[corrections/claude-behavior]]
Auto-recorded corrections.

| Date | Entry |
|---|---|
| 18/11/2026 | Don't present my own design as the user's decision |
| 18/11/2026 | OPEN means open for the user, not a check Claude carries out |
| 19/11/2026 | rtl-fix mod works in remote-control sessions too |
| 19/11/2026 | rtl-fix mod only inserts an RLM mark, not a render hook |
