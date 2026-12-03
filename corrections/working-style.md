# Corrections — Working Style

⚠️ Load only when following a link from [[corrections/index]] for a specific entry, or scanning for a lesson in this topic — not routinely.

---

## 27/10/2026 — Check issue labels before judging branch merge readiness

**Correct fact:** When asked about unmerged issue branches (e.g. watcher fix branches), read the GitHub issue's labels and latest comments first. Do not infer "finished, safe to merge" from a clean worktree, last-commit message or idle sessions.

**Lesson:** Claude said fix/73, fix/76, fix/90 looked finished and mergeable; the issues were held-for-review (#73, #90) and needs-human (#76). Branch state does not show review status.

**Source:** User, pulse-server session 2026-10-27

## 03/12/2026 — Server-side fixes go to the server session, never done by the client session

**Correct fact:** In Pulse, the assistant's responsibility is the client only. For server-side problems it must send the relevant server session a message describing the problem and asking it to fix it. It must not fix server code, run server migrations or make server changes itself. The assistant ran `alembic upgrade head` on the local chat DB to fix a server 502, and the user rejected that.

**Lesson:** The user states the split of responsibility between client and server sessions directly and disagrees with the assistant acting on the server.

**Source:** user, auto-recorded: "אל תשכח שהאחריות שלך זה רק בקליינט. דברים שקשורים לסרבר. אתה רק שולח הודעה לסשן הרללונטי ואתה אומר לו לתקן את זה. אתה לא מתקן את זה. לא מסכים."
