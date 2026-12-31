# REVIEW.md

What a reviewer (person or agent) must check here, and how it breaks. Keep it short. Add a line when a bug or a repeated review rejection shows one is missing.

| Area | Why it matters | How it fails |
|---|---|---|
| Migrations (`prisma/`) | Deploy migrates production by itself, and the schema is never rolled back | The gate in `ec2-redeploy.sh` refuses `DROP` (except index, default, not null, identity), `RENAME`, a type change, `SET NOT NULL`, a required column with no default, and data rewrites. A change the previous container cannot run on also breaks rollback |
| Routes, schemas, response contract | The client is a separate repo and deploy | A removed or renamed field, or a new status code, with no `Client impact:` line |
| Concurrent writes | Requests, AI jobs and daily jobs touch the same rows | Read, check, then write in separate statements. Goal writes outside `withGoalsLock`, AI results stored without the job claim, a check-in saved without its job |
| Guest and terms access (`isAuthenticated.ts`) | Guests are refused by default; accounts that have not accepted the terms may read but not act | A route with the wrong variant, a GET that changes data, or a read that sends data to the AI while `awaitsTerms` is set |
| Private fields in responses | Forum posts and replies can be anonymous | An author id or name returned without `toPublicPost` or `toPublicReply`; a new secret `User` column missing from `excludedUserFields.ts` |
| AI text (insights, summaries, observations) | It is shown to people in recovery, in small cards | A new text path that skips `validateGeneratedText` (length and medical advice), or a prompt and limit that do not match, so users always get the fallback |
| Forum recommendations | Risky posts must not be suggested | A new query, fallback or saved snapshot served without the risk filter |
| Account deletion and cleanup jobs | They delete production data with no one watching | Deleting an account that has just signed in again, or losing the record that its chat data still has to be erased |
| Creates that can be repeated | The client may resend after a lost answer | A create that ignores `Idempotency-Key`, or sends email twice |
| Startup, config and `/api/ready` | The new container must start and pass before the swap | A new variable missing from `custom-environment-variables.ts` or the `-e` list in `ec2-redeploy.sh`; an unhandled rejection at startup. `/api/ready` checks only the database connection, so it stays green when a table, Redis or chat is broken |
| Chat integration | Separate service, version and manual deploy | `CHAT_API_VERSION` differs from the chat repo's `API_VERSION`: chat calls return 404 "Conversation not found" while both health checks pass. An empty value turns chat off (503). A value over the chat's length limit returns 422 |
