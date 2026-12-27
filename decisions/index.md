# Decisions — index

**Why this file exists:** architecture/technical decisions made during sessions in this repo, with
the reasoning behind them (problem, decision, why over alternatives, how to apply) — so a session
doesn't have to re-derive or re-litigate a choice that was already made deliberately.

⚠️ **Load on demand.** This is a log of past decisions, grouped by topic so a session only opens
the one file it actually needs, not every dated entry ever written. Full spec:
`~/Claude/work/projects/RULES.md`.

## Feature & Product Design — [[decisions/feature-design]]
Behavioral/algorithmic design choices inside app features — intervention logic, streak/stats definitions, AI-context construction.

| Date | Entry |
|---|---|
| 10/04/2026 | Reflective Feedback / Bad Day Support intervention system: known design tradeoffs |
| 13/04/2026 | Goals/Milestones stats endpoint: streak definition and schema |
| 10/08/2026 | Check-in gap detection for intervention feedback |
| 27/09/2026 | Error-code granularity: per-factory-method, not per-resource |
| 02/10/2026 | Anonymity is chosen per post/reply (`isAnonymous`), default = last choice; settings toggle removed |
| 02/10/2026 | Anonymity toggle starts off (named) until the user chose otherwise; existing profile values reset to false |
| 09/10/2026 | AI insight prompts: Hebrew wording rules, and one streak line over all check-ins |
| 09/10/2026 | A good check-in gets two insights: the baseline and a motivational one |
| 09/10/2026 | Daily observation rotates through every pattern that applies |
| 11/10/2026 | Check-in AI work moves to a DB job table; SQS and sockets come later |
| 12/10/2026 | Prompts are classes extending one abstract `PromptBuilder` that always adds the language and output rules |
| 13/10/2026 | Post views: one per profile per rolling 24h via a dedicated `/view` call, not a side effect of GET |
| 18/10/2026 | AI texts get hard length limits per kind and language from one `TEXT_LIMITS` table (prompt and validator share it) |
| 19/10/2026 | Check-in AI jobs: two attempts, 10 s apart via `runAfter` (written with the database clock); a re-submit retries at once |
| 24/10/2026 | Check-in AI jobs: a 5 minute sweep re-queues check-ins with no job and failed jobs (last 24 h, database clock, no new column) |
| 29/11/2026 | Referral attribution: one `UserReferral` row per user, first touch wins, from `ref`/`utm_*` kept in an httpOnly cookie |
| 01/12/2026 | Referral rows are never deleted: own id, userId nullable with ON DELETE SET NULL, stats count rows whose user is gone |
| 03/12/2026 | Chat model keeps memories about the user |
| 24/12/2026 | Check-in and its AI job are saved atomically; a failed job save fails the request |

## AI Providers & RAG — [[decisions/ai-and-rag]]
Whether/where to use RAG or embeddings, AI provider fallback strategy, and the infra picked to support them (pgvector, embedding model).

| Date | Entry |
|---|---|
| 11/08/2026 | RAG: not needed app-wide, one legit fit identified for later |
| 12/08/2026 | Post title/body length cap; pgvector confirmed viable; embedding model/vector DB picked for RAG plan |
| 10/10/2026 | Prod primary model: gpt-6.1-sol (supersedes archived 12/08 entry) |
| 10/10/2026 | Fallback: gemini-3.1-flash-lite preferred over claude-sonnet-5-5; Anthropic dropped from the prod chain |
| 11/10/2026 | Considering Bedrock Knowledge Bases instead of pgvector/Qdrant for RAG (not decided) |
| 13/10/2026 | AI text sanitised in code (dashes, curly quotes); an invalid insight is regenerated once before the template |
| 18/11/2026 | Chat uses a provider API key; Bedrock stays Node-only |
| 18/11/2026 | Chat needs guardrails: on topic, no forbidden medical advice |
| 18/11/2026 | RAG adds to the keyword recommendations, does not replace them |
| 18/11/2026 | Chat sees a check-in summary only; check-in AI gets chat topics |
| 18/11/2026 | Chat uses provider prompt caching with a stable prompt prefix |
| 18/11/2026 | RAG variant: pgvector on RDS with Bedrock embeddings, no Knowledge Bases |
| 09/12/2026 | Prod primary model: gpt-6.2-sol replaces gpt-6.1-sol |

## Deployment & Infra — [[decisions/deployment-and-infra]]
AWS EC2/RDS architecture, cost/capacity decisions, and infra-migration root-causing (Render → AWS).

| Date | Entry |
|---|---|
| 13/08/2026 | Single EC2 instance has no automated recovery (flagged as CRITICAL TODO), with 02/09/2026 capacity/rightsizing/IP-stability follow-up. **Implemented 26-27/09/2026** as `pulse-server-asg` (see `docs/ASG-MIGRATION.md`) |
| 07/09/2026 | Root-caused Google OAuth login regression from AWS migration (fix implemented, not yet verified) |
| 13/09/2026 | Fixed EOL Docker base (bullseye→bookworm) + Node 20→24 bump; root-caused intermittent prod latency to a leftover, permission-denied ECS agent baked into the instance's AMI — disabled |
| 16/09/2026 | GCP project consolidation verified + completed — old `healease`/`gen-lang-client-0064017105` projects deleted |
| 28/09/2026 | H4: Cloudflare Tunnel on the client box replaces Flexible SSL + public origin (over Origin CA + reverse proxy) |
| 26/09/2026 | Keep production on RDS, not Neon — private in-VPC DB; ~$15/mo saving not worth the architecture trade-off |
| 26/09/2026 | Cost impact of ASG + Elastic IP calculated: ~$0/mo change (EIP replaces the auto-assigned IPv4 already billed) |
| 26/09/2026 | Corrected topology (domain → client public IP → server private IP); revised IP-stability/ASG plan pending go-ahead |
| 30/09/2026 | Routine runs on Sonnet 4.6, not 5 or 5.5 |
| 21/10/2026 | Use the separate AWS cost tool, not the AWS MCP |
| 27/10/2026 | Watcher fixer merges release PR on green checks |
| 28/10/2026 | Fixer holds on Client-Impact and times out unreviewed releases |
| 28/10/2026 | Risky releases held by a needs-review label at the PR phase |
| 28/10/2026 | Held needs-review PRs carry a what-changed summary |
| 28/10/2026 | Instance metadata hop limit 2 so the container reads the instance role |
| 15/11/2026 | Client moves onto the server EC2 box, not S3 |
| 15/11/2026 | FastAPI chat service: assistant first, design per inter-service report |
| 17/11/2026 | Stay on t3.small, no ARM (t4g.small) move |
| 17/11/2026 | Move RDS to db.t4g.micro (confirmed) |
| 17/11/2026 | Job queue is RabbitMQ, not SQS or BullMQ |
| 18/11/2026 | Check-in AI moves onto RabbitMQ with a Postgres outbox |
| 18/11/2026 | Apply the review fixes to the plan, except 8 and 9 |
| 18/11/2026 | Chat transport is WebSocket on Node, not SSE |
| 18/11/2026 | RabbitMQ on the app box now; chat uses a provider key |
| 18/11/2026 | No separate disk for RabbitMQ, the sweeper rebuilds the queue |
| 18/11/2026 | Queue consumer concurrency starts at 2, tuned after load test |
| 18/11/2026 | Cloudflare stays the front door, CloudFront not added |
| 18/11/2026 | Redis is a firm part of the plan, with cache rules |
| 18/11/2026 | Database class change at 23:00 local time on migration day |
| 18/11/2026 | Load test plan: three runs with a fake model, under 80% memory |
| 18/11/2026 | AWS Activate credits are a task, not part of the plan |
| 18/11/2026 | Keep Secrets Manager, no merge; trim two unused entries |
| 18/11/2026 | Old client box is deleted only after the new client runs successfully |
| 18/11/2026 | Proposed plan values approved; migration day tentatively 18 Nov |
| 18/11/2026 | Box migration first, Redis and RabbitMQ after; DB window 21:00 UTC |
| 18/11/2026 | Compose holds only the long-lived containers; server and client keep blue/green scripts |
| 19/11/2026 | Real routine test users in production; passwords in .env only |
| 22/11/2026 | B5 deploy-script network wiring: bridge swap, D1-D5 approved |
| 22/11/2026 | B4: second Cloudflare tunnel for the new app box |
| 23/11/2026 | J5-J7 move to a separate goal after the migration |
| 23/11/2026 | Issue #81 is separate work; snapshot deletions are Claude's job |
| 01/12/2026 | The ship rules are the only deploy gate: no required reviewer on `aws-production` |

## Database & Performance — [[decisions/database-and-performance]]
Indexing, pool/timeout and counter decisions for the Postgres layer, what was rejected, and the follow-ups chosen.

| Date | Entry |
|---|---|
| 03/10/2026 | DB performance pass: trigram search, stored `replyCount`, per-session `statement_timeout`, slow-query log; toggle-transaction rejected; views counter + profile cache chosen next |
| 13/10/2026 | Profile lookup cached in memory for 30 s (id and timezone only), invalidated on profile update |
| 13/10/2026 | Reply totals read from stored `replyCount`; replies of pending-deletion authors count |
| 13/10/2026 | Plain `User.deletedAt` index for the purge (no partial index); interaction id lists capped at 1000 |
| 13/10/2026 | Cursor pagination is additive: optional `cursor` beside `page`, keyset on the item id |
| 13/10/2026 | `pg_stat_statements` ships as a migration; RDS default parameter group already preloads it |
| 25/10/2026 | Plain `DailyCheckIn(createdAt)` index for the 5 minute AI job sweep, its own `CREATE INDEX`-only migration |

## Security & Privacy — [[decisions/security]]
Owner positions and recommended approaches from security audits — auth/verification, account lifecycle, AI data, rate limits.

| Date | Entry |
|---|---|
| 28/09/2026 | Security audit follow-up: owner positions on H1 (no signup verification), M2 (deactivate-only), M4 (per-user limit), L1 (QUERY rejected), L7 (password policy) |
| 28/09/2026 | Account deletion = 30-day countdown + support for immediate; Google links only into verified local accounts |
| 29/09/2026 | Remaining audit findings: M3 opt-out toggle, L9 image host allowlist, M6 basic headers + CSP report-only, overnight commit+merge-local authority |
| 02/10/2026 | Account deletion keeps replies as `deleted-user` (nullable author, SET NULL); posts still deleted |
| 21/10/2026 | Support tickets stored: service key for the Claude reader, 6-month (closed) and 24-month (never closed) retention, purged accounts keep tickets until retention |
| 27/10/2026 | Reader excerpts redact emails, phones, long numbers (9+ digits) and links before the 120-char cut; names and addresses not caught |
| 25/10/2026 | Support reader limiter: failed-auth limiter per IP (10 / 15 min) before auth, one shared valid-read bucket (30 / 15 min) after it |
| 27/10/2026 | Reader ticket detail: full message redacted like the excerpt, but links cut to domain + first path segment instead of `[link]`; no replies |
| 24/11/2026 | AI notes sharing becomes opt-in with a re-ask prompt |
| 03/12/2026 | Chat model gets the user profile without identifiers |
| 03/12/2026 | Chat profile and memory need consent and privacy wording |
| 03/12/2026 | First name goes to chat model before the consent toggle |
| 20/12/2026 | Guest sign-in requires `X-Requested-With`: a missing header is logged now, enforced (403) by the `REQUIRE_GUEST_HEADER` flag once the client sends it |

## Dev Workflow & Git Hooks — [[decisions/dev-workflow]]
Repo tooling decisions — git hooks, husky wiring, commit conventions.

| Date | Entry |
|---|---|
| 07/09/2026 | Root cause of lost post-commit version-bump hook: `.husky` gitignored + husky never wired up |
| 30/09/2026 | Error-watcher records: `docs/prod-errors/` index + files, on a local `monitor/records` branch amended each run and shipped only with a fix |
| 30/09/2026 | Scheduler runs the full /review on its change before creating a PR |
| 11/10/2026 | Error-watcher checkpoint lives in an untracked file; `index.md` gets it only when records are committed, so quiet runs need no git writes |
| 18/10/2026 | AWS error watcher files GitHub issues; a separate fixer routine publishes a plan, waits for the owner's `approved` label, then fixes |
| 18/10/2026 | The fixer routine treats every issue the same, whoever filed it (owner-authored, no label needed); one plan/approval/fix path |
| 18/10/2026 | Public repo: issues carry a short summary only, details stay local; others' issues only notify the owner, who hands one over with an `@claude` comment |
| 21/10/2026 | One shared fixer routine with a profile per repo; watchers only file issues; client-breaking or migration fixes are held for the owner's `ship-ok`; cross-repo work uses a linked issue |
| 21/10/2026 | Routines report to Bar through ntfy: the fallback after remote control did not work |
| 22/10/2026 | Questions to the user go on a question artifact answered by comment |
| 28/10/2026 | The Prisma client is generated by `pretypecheck`, `pretest` and `pretest:integration`, with a dummy `DEV_DATABASE_URL` default |
| 02/12/2026 | Document manual junction sync for shared skills in each repo's CLAUDE.md |
| 03/12/2026 | Non-production changes stay local and ship with the next production-affecting change |
| 09/12/2026 | Claude may add ship-ok in interactive sessions after green checks |
| 24/12/2026 | Stay on Prisma 7 for now, follow Prisma 8 |

## Chat Country — [[decisions/chat-country]]
Auto-recorded decisions.

| Date | Entry |
|---|---|
| 24/11/2026 | Claude may sign off the chat hotline table |

## Design System — [[decisions/design-system]]
Auto-recorded decisions.

| Date | Entry |
|---|---|
| 02/12/2026 | pulse--client chat parts build on shadcn base elements |
| 03/12/2026 | Use logical start/end CSS properties instead of left/right for RTL/LTR |
