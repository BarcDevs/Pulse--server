# Git Rules

## Before Committing
1. `npm run typecheck`
2. `npm run lint:check`
3. `npm test`
4. Env vars via config exports only — never direct access to env
5. No commented-out code

## Commit Rules
- **No commit with lint warnings** (Bar, 2026-12-03). If the linter reports warnings, fix them first, then commit. The linter runs with zero allowed warnings and the pre-commit hook enforces it on staged files (chat: ruff and mypy, which already fail on any finding). The pre-commit hook also runs the typecheck (`tsc --noEmit`, chat: `mypy .`), and `ALLOW_LINT_WARNINGS` never skips it. Only exception: warnings unrelated to this commit's topic (in files it does not touch). Then commit with `ALLOW_LINT_WARNINGS=1 git commit ...` and fix those warnings in the very next commit, so every later commit is clean. Never use `--no-verify`.
- **Changes with no effect on production ride along, never ship alone** (Bar, 2026-12-03). Lint rules, git hooks, `GIT_RULES.md`/`CLAUDE.md` edits, dev tooling, docs and other changes that do not alter what runs in production are committed locally but not pushed, and never get their own PR or Deploy. They stay on the local integration branch and leave together with the next change that does affect production, in the same `development` -> `main` PR. If a change mixes the two kinds, split it so the production part is its own commit.
- **NEVER run `git reset --hard`, ever, in any session or situation** (Bar, 2026-12-01; hard deny in settings, D-2026-12-05). It discards commits with no way back. To tidy a diverged branch, back it up first and use a new branch from the target plus `cherry-pick`, or a rebase. If it seems unavoidable, hand Bar the command to run himself.
- **Commit on your own judgment** (Bar, 2026-12-03): when a piece of work is done and the checks pass, commit it without asking; the user is stepping back and wants the freedom. This covers commits only. Push, merge, PR and deploy still need the user's word, and commit messages and branch rules below still apply.
- **Exception - records (user decision 2026-09-21):** a commit that ONLY records a correction or decision (`corrections/`, `decisions/` and their `index.md` rows) is made in the same turn as the correction, as a `docs` commit, without asking and without waiting for a "commit" instruction. Every session, not just this one. It does not extend to any other change.
- Don't run /commit skill on small fixes, formatting or docs changing
- Commit messages: imperative, present tense, describe what was **implemented** not just what changed
- Generate messages with /caveman-commit skill
- **Never claim commit succeeded without running actual `git commit`** — /caveman-commit is drafting only
- When committing after review fixes: include original work scope, not just the fix
- Use branches for features/fixes
- **Every separate piece of work gets its own branch.** At the start of any new piece of work, check `git branch --show-current`; if it is not a branch for that work, create one (`rfc/<topic>`, `feat/<topic>`, `fix/<topic>` etc.) before the first commit, without waiting to be asked. Never pile unrelated work onto whatever branch happens to be checked out.
- Conventional commits: `feat`, `fix`, `docs`, `style`, `rfc`, `test`, `chore`. Breaking changes: `feat!:`
- Think on what the current commit job is before deciding if it either `feat`, `rfc`, `fix`, etc and REPORT BACK your reasoning - Don't just mechanically label as `feat` for everything.
- *IMPORTANT:* refactor job - always name `rfc` instead of `refactor`!
- If you're not sure, read `"C:\Users\66bar\OneDrive\documents\Programming\conventional-commits-cheatsheet.md"` for more info
- **Always push tags** — whenever pushing a branch, also push tags (`git push origin --tags`). The version-bump hook tags every bumped commit locally; unpushed tags leave the remote's versions stale.
- **Always pull before pushing** — before any `git push` (a branch, `development`, tags), run `git pull --ff-only origin <branch>` first; if it can't fast-forward, fetch and rebase or merge, then push. Never push from a stale branch: `development` must always contain `origin/development`, so local → development → main stays in sync.
- Atomic commits — one change or fix per commit
- Claude's plans must never be committed
- Use /commit skill only when user explicitly invokes it — never on plain "commit"
- **"open pr" = "open the PR and merge it if CI is green"** (user alias, 09/10/2026). Opens `development` → `main`, waits for all checks, merges if every one passes; if any fails or is pending, stop and report. **Before merging any PR to `main`, run the PR phase of the ship rules on it** (`scripts/deploy/classify-release/pr-cli.ts`, with `LAST_DEPLOYED_SHA` = the newest `aws-production` deployment whose newest status is `success`, `HEAD_SHA` = the PR head, `PR_TEXT_FILE` = the PR body and comments). If it says `hold`, label the PR `needs-review`, post its comment, and stop: tell the owner it needs `ship-ok` and wait. Never merge it first and clear it afterwards: the deploy's classify has already run by then, the label does not trigger it, and it needs a manual Deploy re-run. **A release PR labelled `needs-review` is never merged** (not by Claude, not by the routine) until the owner clears it with `ship-ok` or by removing the label; it stays open on the owner's PR list. Merging only queues the Deploy workflow: the ship rules (`docs/DEPLOYMENT.md`) decide whether it deploys by itself or is held with `needs-review` until the owner clears it. If the merge is blocked (e.g. the stacked-PR asynchronous-merge error, or a permission denial), report it; do not work around it.

## PRD and README stay current
Whatever changes what the product does also updates `docs/TECHNICAL_PRD.md` in the same piece of work: a recorded decision, a design change, user or owner feedback, a GitHub issue, a bug fix that changes behaviour. Not only new features. A design change also updates the design files it contradicts. The `README.md` of every repo the change touches is updated in the same piece of work when it describes what changed (features, setup, commands, API, deployment).

Enforced by the `commit-msg` hook and the `PRD gate` check on PRs to `main` (`scripts/prdGate.mjs`): a `feat`, `fix` or `!` commit, or one that touches `decisions/`, needs `docs/TECHNICAL_PRD.md` staged, or a message line `PRD: <section or server commit>` or `PRD: none (<reason>)`.
In a repo with a `README.md`, a `feat`, `fix` or `!` commit also needs it staged, or a line `README: <section or commit>` or `README: none (<reason>)`.
The design lives in the Design artifact, which git does not see: whoever changes it updates the PRD in the same task, or writes why not.
User feedback and GitHub issues do not pass through git: whoever handles one adds it to the PRD, or writes why not.

## Before a release
- Release through the `pulse-deploy` skill: invoke it, do not improvise the steps.
- Run `/review-agents release`. No PR to `main` is merged and no deploy is dispatched while it blocks.
- The PR body follows `.github/PULL_REQUEST_TEMPLATE.md`: how it was tested, how to revert, review outcomes, PRD and README.
- A reviewer rejecting the same thing twice: fix the source (lint rule, test, `CLAUDE.md`, `REVIEW.md`), not only the code.
- A bug that reached production gets a case in `docs/review-evals.md`.
