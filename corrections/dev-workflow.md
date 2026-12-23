# Corrections — Dev Workflow

⚠️ Load only when following a link from [[corrections/index]] for a specific entry, or scanning for a lesson in this topic — not routinely.

---

## 27/10/2026 — Check issue labels before advising on unmerged issue branches

**Correct fact:** When asked about unmerged issue branches, check the status on the issue entry first (its labels, e.g. `held-for-review`, `needs-human`) before recommending a merge. The assistant wrongly treated fix/73, fix/76 and fix/90 as ready to merge, while 73 and 90 are held-for-review and 76 is needs-human.

**Source:** user, auto-recorded: "73 and 90 are `held-for-review`, with #76 `needs-human`. next time im asking u about unmerged issue branches, you should check their status on the issue entry first"

## 28/10/2026 — Watcher asks mid-fix design questions in an artifact, not needs-human

**Correct fact:** When the watcher fixer hits a design question mid-fix (e.g. review flags a HIGH risk with a recommended option), it must post the question as an artifact on the issue, like the pre-fix plan questions, and wait for the answer. It must not label the issue needs-human and stop.

**Lesson:** User, on #76: 'if it has a question mid-fix, it should just ask it in an artifact like always. It doesn't matter if it is mid-fix or pre fix.' #76 was locked as needs-human over one simple A/B/C design choice that an artifact question would have resolved.

**Source:** user, auto-recorded: "recorded by the session"

## 28/10/2026 — Commit type chosen mechanically as feat, bumping minor

**Correct fact:** Claude labelled the #83 CloudWatch error-log shipping commit `feat`, which made the post-commit hook bump the version to 1.30.0 (minor) and pushed tag v1.30.0. Observability plumbing with no API or client change is not a feature: pick the commit type by what the change does for consumers and report the reasoning before committing, as GIT_RULES.md requires.

**Lesson:** User asked 'Why did you mark it as a feat to bump minor?' and chose to rewrite to a patch bump. GIT_RULES.md says to think about the commit type and report the reasoning, not label everything feat. The hook bumps only for feat/fix/rfc/refactor/perf (chore bumps nothing), so the type decides the version.

**Source:** user, auto-recorded: "recorded by the session"

## 19/11/2026 — Commit finished work before starting the next change

**Correct fact:** When a set of files is done, commit them before starting the next change instead of leaving them uncommitted and moving on. The user pointed out that finished files were left uncommitted when the assistant moved to a new change.

**Source:** user, auto-recorded: "שאלתי למה לא עשית את הקומיט לקבצים שסיימת לעבוד איתם, עשית שם שינוי, סיימת איתו, עכשיו אתה מוכן לשינוי הבא, נכון? אז אתה אמור לעשות קומיט לפני השינוי הבא."

---

## 30/11/2026 — A held release needs a manual Deploy re-run; `ship-ok` alone does not deploy

**Correct fact:** Claude merged a release PR (migration, schema, routes) to `main` without the fixer, so it had no `needs-review` label and the merge was not blocked. The Deploy workflow's `classify` job then held the release and skipped the rollout. Adding `ship-ok` afterwards does nothing by itself: Deploy only starts from a finished CI run on `main` (`workflow_run`) or `workflow_dispatch`, never from a label. The owner had to re-run the Deploy workflow by hand. In the normal flow the fixer labels a sensitive PR `needs-review`, `Held release check` blocks its merge, the owner clears it, and only then does the merge deploy by itself.

**Lesson:** before merging a PR that touches held areas (migrations and schema, routes, auth, config, the deploy path, the lockfile; see `docs/DEPLOYMENT.md`), tell the user it will be held and ask them to clear it first; if it is merged held anyway, say upfront that clearing needs a manual Deploy re-run and give the run link. Do not describe `ship-ok` as the whole step. A green Deploy run is not proof of a rollout: check that the `Build, push, and roll out` job ran and that `Verify live` passed.

**Source:** user: "אני צריך גם להריץ את הדפלוי ידנית? ... אם הדפלוי חסום אני צריך להריץ אותו בנוסף ל-ship-ok", then asked to record it as a correction in both repos.

---

## 30/11/2026 — graphify is local-only; do not run `graphify update` in cloud sessions

**Correct fact:** `CLAUDE.md` says to run `graphify update .` after changing code, but the graph lives on the owner's machine. In a cloud session (Claude Code on the web) it is not run.

**Lesson:** skip the post-change graphify step when the session runs in the cloud; mention it only if asked. Do not list it as an open item.

**Source:** user: "גרפיפיי זה עניין לוקאלי זה לא אמור להתבצע על הענן".

---

## 01/12/2026 — Merged a held release again before it was cleared (repeat of 30/11)

**Correct fact:** Claude merged release PR #146 to `main` although the ship rules were certain to hold it (it touches `config/`, `.github/` and `.claude/routines/`), and without labelling it `needs-review`. The deploy's `classify` ran at once and skipped the rollout; the owner's `ship-ok` came 13 minutes later, after the check had run, and nothing re-runs it. The same happened with #144 on 29/11. A held PR labelled `needs-review` cannot merge (`Held release check`), so the owner clears it first and the merge deploys by itself.

**Lesson:** the PR phase (`pr-cli.ts`) is what labels a held PR, and only the fixer routine ran it. A session that opens or merges a release PR itself must run it first, label `needs-review` when it says hold, and wait for the owner's `ship-ok`; merge only after that. Telling the owner to add `ship-ok` after a merge is the failure, not the fix. The rule is now in `GIT_RULES.md` ("open pr").

**Source:** user: "זה כבר פעם שנייה שזה קורה ... זה לא הגיוני שזה קורה כל הזמן".

## 01/12/2026 — Commit leftover changes when told to; never offer to reset them

**Correct fact:** When the user says to commit uncommitted changes, commit them. Do not propose resetting or discarding those files, and do not argue about it. This extends the existing rule to commit finished work, and it applies to the pulse client repo.

**Source:** user, auto-recorded: "אתה ממש, ממש, ממש לא מאפס קבצים. אמרתי לך, תעשה קומיט, אז תעשה פאקינג קומיט, תפסיק להתווכח איתי."

## 03/12/2026 — Client session hands server and chat work to their sessions

**Correct fact:** The session responsible for the Pulse client changes only the client. Anything in pulse--server or pulse--chat is sent as a message to the relevant session, which does the fix; this session does not.

**Lesson:** Bar corrected it after the session edited server and chat code itself (rename endpoint, activity slug) and started on the chat prompt: "האחריות שלך זה רק בקליינט".

**Source:** user, auto-recorded: "recorded by the session"

## 23/12/2026 — A fix with an agreed decision goes as a plan page, never small-fix

**Correct fact:** `small-fix` makes the fixer write its own short plan from the code and its record only, never from the issue text or comments. So a fix that comes with a specific decision the owner made must go as a plan page with a `**Plan for #N**` comment and `approved`, which the fixer must follow. Use `small-fix` only when any reasonable fix is fine.

**Lesson:** On #184 the owner agreed in Claude Duet that `REQUIRE_GUEST_HEADER` is read as JSON and a bad value stops startup. Claude added only `small-fix` and wrote the decision nowhere the fixer reads, so the fixer built a startup warning (the option the issue body itself suggested) and it went into release PR #185. The agreed fix was moved into the #186 plan.

**Source:** user: "כן, ותוסיף קורקשן על הטעות שלך." (asking for this record after the #184 mix-up)
