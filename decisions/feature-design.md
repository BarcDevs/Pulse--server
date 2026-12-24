# Decisions — Feature & Product Design

⚠️ Load only when following a link from [[decisions/index]] for a specific entry, or scanning for
context in this topic — not routinely.

---

## 10/04/2026 — Reflective Feedback / Bad Day Support intervention system: known design tradeoffs

**Implemented (MVP):** Weight-based low-state detection with clamped ranges [0.7-1.0]/[0.6-1.0]/[0.5-0.9]; mode degradation FULL -> SOFT -> SILENT based on consecutive occurrences; emotional severity priority rules (LOW_MOOD <=2 always primary, HIGH_PAIN >=9 secondary); intervention tracking preserved internally even in SILENT mode. Code: `src/services/feedback/` (`interventionOrchestrator.ts`, `interventionSuppression.ts`, `interventionLogger.ts`, `aiRenderer.ts`, `messageAssembler.ts`).

**Known tradeoffs, not yet fixed:**
1. **Fixed weight ranges bias toward users with naturally low mood** (e.g. chronic-depression baseline) — LOW_MOOD constantly triggers at weight >=0.7 for them vs. rarely for a baseline-7 user. Fix: per-user baseline calibration after a 30-day burn-in, normalize thresholds relative to the user's own distribution. Priority: medium, after retention stabilizes.
2. **SILENT mode shows nothing to the user** — solves notification fatigue but risks reading as "the system stopped caring." Options considered: (A) subtle "we're monitoring, rest easy" UI indicator, (B) batch SILENT insights into a weekly digest, (C) optional "here's why we're quiet" explanation. Priority: medium, implement if retention dips during SILENT phases.
3. **No effectiveness measurement loop** (the big one) — interventions are generated/suppressed with no metric validating the strategy works: no data yet on whether interventions improve next-day mood, whether mode degradation helps or hurts retention, or which users benefit from suppression vs. constant support. Fix: track `nextDayMoodDelta` and `engagementResponse` ('checked_in'/'skipped'/'abandoned') per intervention (mode, primaryReason, severity), starting an outcome-correlation table `InterventionOutcome`. Unlocks A/B analysis (SOFT vs FULL), reason/severity effectiveness tuning, engagement early-warning, and decision-rule retraining from real outcomes instead of just detection thresholds. Depends on 30+ days of production data. Priority: high once that data exists — this is the structural blocker for optimizing the whole system.

**Monitoring queries to run once in production** (against `interventionLogger` output):
- **SILENT-mode engagement risk:** flag a user with >=2 consecutive SILENT interventions AND a missing check-in the next calendar day. Warning at ~5% of users, critical at >10% with 3+ consecutive SILENT + 2 missed check-ins. Action: sample 5-10 affected users, check profile notes, A/B an ultra-soft acknowledgment against SILENT if it's a UX issue.
- **AI/fallback tone drift:** flag `fallbackUsed=true` on day N followed by `aiUsed=true` within 2 days with `toneMismatchRisk=true`. Warning at >5 users/week, critical at >20 (likely model divergence). Action: manually audit AI vs. fallback messages for the same (reason, severity) pair; update fallback templates or check for AI prompt drift.
- Run SILENT-risk daily, tone-drift ~3x/week. Do not tune thresholds, add intervention types, or expand the AI prompt until 30+ days of production data exists.

**How to apply:** When picking up any of these (post-MVP, per the priorities above), start from `src/types/feedback.ts` and `src/services/feedback/interventionLogger.ts` for the existing logged fields (`silentModeUsed`, `fallbackUsed`, `aiUsed`, `toneMismatchRisk`, `primaryReason`, `severity`) — the outcome/monitoring work builds on top of what's already logged, no new instrumentation needed to start.

---

## 27/09/2026 — Error-code granularity: per-factory-method, not per-resource

**Problem:** Implementing the locked 2026-09-15 error-code decision (server stays language-agnostic,
client owns translation table) required picking a code shape for ~75 `errorFactory.*` call sites,
notably `errorFactory.generic.notFound('Post'|'Milestone'|'Goal'|'User'|...)` — 15+ open-ended
resource names passed as dynamic English text.

**Decision:** One fixed `code` per factory method (e.g. `NOT_FOUND`, `AUTH_UNAUTHORIZED`,
`VALIDATION_GENERIC`) — ~13 codes total — rather than a distinct code per resource
(`NOT_FOUND_POST`, `NOT_FOUND_MILESTONE`, ...). The resource/property name moves to a
`params: Record<string, string>` field on the error (e.g. `params: { resource: 'Post' }`) for
client-side interpolation, alongside the existing English `message` (kept as-is, diagnostics only).

**Why over per-resource codes:** per-resource codes would mean a new client translation entry
every time a new resource type is added server-side — open-ended and easy to silently miss. Fixed
codes + `params` keep the client's translation table bounded and resource-agnostic.

**How to apply:** `src/constants/errorCodes.ts` is the single source of truth for the code set —
add a new code only when a genuinely new *category* of error is introduced (new factory method),
never per resource/entity. `CustomError` and all four subclasses take `code` as their 2nd
constructor arg and an optional `params` as their last; `serializeErrors()` includes both. Code:
`src/errors/`, `src/errors/factory/`, `src/middlewares/errorHandler.ts` (fallback uses
`INTERNAL_ERROR`). Docs: `README.md#error-responses`, `docs/TECHNICAL_PRD.md`, client `README.md`.

---

## 13/04/2026 — Goals/Milestones stats endpoint: streak definition and schema

**Streak definition (chosen):** consecutive calendar days with >=1 completion event (goal OR milestone combined) — not "consecutive completions in sequence," which is meaningless once a user has multiple goals running at once. Aligns with habit-formation psychology and stays stable for coaching logic across multiple goals. Code: `src/lib/checkInStats.ts`, `src/controllers/recoveryGoalController.ts`.

**Response shape:** a compact aggregation DTO per goals/milestones (`totalCreated`, `completed`, `completionRate`, `streak`, `active`, `paused`, `byCategory` for goals) — deliberately excludes timeline/daily breakdown, which belongs in a separate future analytics endpoint. Filters: `fromDate`/`toDate` (ISO 8601), `category` (PHYSICAL/MENTAL/LIFESTYLE, filters goals only - milestones inherit via their goal's category).

**Why designed this way:** this endpoint is meant as a telemetry-layer foundation for AI insight generation, relapse-pattern detection, and engagement risk scoring later — kept compact now specifically to avoid a rewrite when those consumers show up.

---

## 10/08/2026 — Check-in gap detection for intervention feedback

**Problem:** `contextBuilder.ts` builds AI intervention context from the last 7 check-in records (`checkInModel.getCheckIns(profileId, 7)`), ordered by `checkInDate desc`. If a user has a reporting gap (e.g. 3 weeks of silence), those 7 records can span a much longer real time window than 7 days. `determineTrendDirection` computed mood/pain deltas across that window with no gap awareness, so the AI could describe a "trend" that's actually two disconnected time periods — factually derived from real data, but temporally misleading.

**Decision:** Don't change the fetch (still `take: 7`, no date-range query, no extra DB round-trip). Instead, derive the gap from `checkInDate` values already in hand:
- Added `FEEDBACK_DETECTION.TREND.GAP_DAYS_THRESHOLD` (`src/constants/feedback/detection.ts`).
- Added `gapDays` to `InterventionContext.trend` (`src/types/feedback.ts`), computed as the largest gap between consecutive check-ins in the window (`contextBuilder.ts: calculateMaxGapDays`).
- If `gapDays >= GAP_DAYS_THRESHOLD`, `determineTrendDirection` forces `'stable'` instead of computing a delta.
- `aiRenderer.ts` prompt includes an explicit note when the gap exceeds threshold, instructing the AI not to imply a continuous trend.

**Why this approach over alternatives:** A date-windowed query (e.g. `WHERE checkInDate >= now() - 7d`) would silently return fewer/zero records on a gap instead of surfacing it, and adds a query variant to reason about. Computing the gap from already-fetched data costs nothing extra and lets both the deterministic trend math and the AI prompt react to it explicitly.

**How to apply:** Any other consumer of `getCheckIns` history for trend/streak logic (e.g. `progressInsightsService.ts`, `recommendationsService.ts`) should be checked for the same blind spot if it computes deltas across a record window without checking `checkInDate` continuity.

Implementation uses the existing `dayInMs` from `src/constants/time.ts` for the ms→days conversion (caught in review — first pass hardcoded `1000 * 60 * 60 * 24` instead of checking for an existing time-constants file).

**Follow-up (12/08/2026):** `GAP_DAYS_THRESHOLD` started at 10, dropped to **7** — too large relative to the 7-check-in fetch window; symmetric with it is simpler to reason about ("gap exceeding one check-in cycle voids the trend").

**TODO (future):** expose `trend`/`gapDays` to the client response — currently computed but discarded after prompt-building, only the AI's free-text output reaches the user. Positive ('up') trends are already fed into the AI prompt today, just not surfaced as structured data. **TODO (future):** split intervention feedback into two distinct messages (trend-change feedback + supportive feedback) instead of one blended AI response.

---

## 02/10/2026 — Anonymity is chosen per post/reply, not in settings

**Problem:** anonymity was one profile-wide setting (`anonymousParticipation`, default true) in the settings page, so a user could not be anonymous in one thread and named in another.

**Decision (owner):** each post and reply carries its own `isAnonymous` flag, chosen with a toggle on the post and reply forms, and the settings toggle goes away. The toggle starts from the user's last choice, which is stored on the profile (the existing `anonymousParticipation` column, now meaning "last choice" and updated on every create) and is not shown in settings. The alias stays the same per user (`anonymous-<profile id prefix>`), so one voice can be followed in a thread. Owner confirmed the linking is intended, not a cost: a different alias on every post or reply would be confusing, because the same person would look like many strangers. The flag is fixed at creation and can't be edited afterwards. Existing posts and replies are backfilled from their author's current setting (no real data existed at decision time).

**Why over alternatives:** a new alias per post would stop linking but make a user look like a stranger in their own thread; defaulting always to anonymous or always to named was rejected in favor of remembering the last choice so the form matches what the user usually wants.

**How to apply:** the author shown on a post or reply comes from that item's `isAnonymous`, never from the profile. The old profile column is kept (the deploy gate blocks DROP COLUMN) and only stores the last choice.

---

## 02/10/2026 — The anonymity toggle starts off (named) until the user has chosen otherwise

Follows the per-post anonymity entry above and changes its default.

**Decision (owner):** the toggle on the post and reply forms starts OFF. It only starts ON if the user's previous post or reply was made anonymous. The remembered value (`Profile.anonymousParticipation`) therefore defaults to `false`, and the migration reset every existing profile to `false`, because the old value was just the old default (the column cannot tell a stored default from a real choice, and nobody had chosen under the per-post model). Posts and replies already created keep their own `isAnonymous`, so nothing visible changed.

**Why:** the owner wants named posting to be the starting point and anonymity to be an explicit choice each time it is first made.

**How to apply:** a new profile is created with `anonymousParticipation = false`; never seed or backfill it to `true`.

---

## 09/10/2026 — AI insight prompts: Hebrew wording rules, and one streak line over all check-ins

**Problem:** generated Hebrew said "המצב רוח", used an en dash and "ההליכה". The streak in the prompt was computed from the 7 latest check-ins only, so it could never exceed 7 while the dashboard showed the real one (18).

**Decision (owner):** the language instruction of every insight and observation prompt now says: use the exact term `מצב הרוח` for mood, never use em dashes, en dashes or typographic quotes, and write activity names as bare nouns without a leading definite article. The insight service also computes current streak, best streak and total check-ins over all check-ins (one dates-only query) and passes them as `metadata.stats`. The prompt still receives only the 7 latest check-ins. The streak is one line: `Current streak: 18 days (best streak: 24 days)`. The weekly prompt also gets total check-ins, average pain and today's check-in.

**Why over alternatives:** sending more than 7 check-ins costs tokens and changes what a "weekly" summary is about, while the stats are one line. Fixing the wording in the prompt (not in the saved text) keeps every future generation right.

mmit/co**How to apply:** `languageInstruction` lives once in `src/lib/prompts/sharedInstructions.ts` since 12/10/2026 (it was two copies before). The database returns check-ins newest first, so helpers pick "latest" and "recent N" by `checkInDate` (`getLatestMood`, `extractRecentActivities`, `extractRecentNotes`), never by array position.

---

## 09/10/2026 — A good check-in gets two insights: the baseline and a motivational one

**Decision (owner):** when a check-in is good (mood 7 or more and pain 4 or less, `isGoodCheckIn`), the service creates the usual baseline insight and then also a `MOTIVATIONAL` insight (classification `baseline`). It is skipped when the baseline already is `MOTIVATIONAL`, because `AIInsight` is unique on (checkInId, type). Both use the same stats.

**Why over alternatives:** low check-ins already get an intervention insight, good ones got only the generic summary. A second insight needs no schema change and the dashboard already lists every insight of the latest check-in.

**How to apply:** the thresholds equal the daily observation's `better_days_pattern` (separate constants today, change both together). Ordinary check-ins still get exactly one insight.

---

## 09/10/2026 — Daily observation rotates through every pattern that applies

**Problem:** `detectObservationType` returned the first rule that matched. `activity_consistency` (an activity in 3 of the last 5 check-ins) is first, so `pain_improvement` and `better_days_pattern` were never reached for anyone who logs activities.

**Decision (owner):** "the order shouldn't hide anything". `detectAllObservationTypes` lists every pattern that applies; `detectObservationType(checkIns, rotation)` shows one, and the service passes days since epoch, so each pattern gets its turn on different days. The generic `checkin_consistency` stays a last resort, used only when nothing specific applies.

**Why over alternatives:** reordering priorities would only hide a different pattern. Showing several cards at once was not wanted (one card per day, cached per day).

**How to apply:** add a pattern by pushing to the list in `detectAllObservationTypes`, never with an early `return`. The default `rotation = 0` keeps the old first-match behavior for callers that do not pass one.

---

## 11/10/2026 — Check-in AI work moves to a database job table; SQS and sockets come later

**Problem:** `POST /check-ins` awaits up to three AI calls, so a slow provider can exceed the Next.js 30 s proxy timeout and fail a check-in the server already saved.

**Decision (owner):** the check-in is returned as soon as it is stored; insight and recommendation generation run from a job table (`CheckInAiJob`, one row per check-in, claimed with `FOR UPDATE SKIP LOCKED`, stuck `RUNNING` jobs reclaimed after a timeout). The client polls the existing `GET /check-in`. In-process fire-and-forget was rejected: a restart mid-work loses the job. SQS is deferred to the scaling list. Server push over a socket is planned once the chat feature exists, reusing the same connection.

**Why over alternatives:** the job table is as durable as SQS with no new AWS infra, IAM or local-dev stub, and `SKIP LOCKED` keeps two ASG instances from running one job twice. SQS costs almost nothing in money (free tier covers 1M requests a month) but adds a queue, a dead-letter queue, a consumer and a local stub. A socket now would need a persistent connection through the Next.js rewrite and Cloudflare Tunnel plus pub/sub for two instances, too heavy for a 5-15 s wait.

**How to apply:** keep job claiming behind one model function so the worker can later be swapped for an SQS consumer or a socket notification without touching the check-in flow. A retried job must upsert insights (unique per check-in and type), never insert.

---

## 12/10/2026 — Prompts are classes extending one abstract `PromptBuilder`

**Problem:** the language rules existed as two copies and the progress and check-in feedback prompts had none, because each prompt was a free function that had to remember to call the shared pieces.

**Decision (owner):** every AI prompt is a class in `src/lib/prompts/` extending the abstract `PromptBuilder<TInput>`. A subclass defines `role()` and `body()`; `build(input, language)` always assembles role, language rules, body and output rules, in that order. Plain-text prompts get the final-text rule by default; JSON prompts (observation, check-in feedback) override `outputRules()` to return nothing. Shared text lives in `sharedInstructions.ts`.

**Why over alternatives:** plain functions (the first version, and the style elsewhere in `src/lib`) left the "remember to add the language rules" step to each author, which is exactly how two prompts missed them. A small `assemblePrompt` function would also work, but the owner preferred finishing the refactor with the class now over revisiting it later. Classes are otherwise used here only for the `AIProvider` hierarchy, so this is a deliberate exception to the function style.

**How to apply:** a new AI pipeline adds `<Name>PromptBuilder.ts` extending `PromptBuilder`; never build the language or output rules by hand in a subclass. Call it as `new XPromptBuilder().build(input, language)`.

---

## 13/10/2026 — Post views: one per profile per rolling 24h, via a dedicated call

**Problem:** `Post.views` was never incremented, so the "popular" sort and the recommendation score ran on zero.

**Decision (owner):** a `PostView(profileId, postId, lastViewedAt)` row per pair. `POST /forum/posts/:postId/view` counts a view when the pair has no row, or its `lastViewedAt` is older than 24h, then resets `lastViewedAt`; `Post.views` goes up only when it counted. The author's own opens are skipped. The dedup key is the logged-in profile, not the IP, and no IP is stored. The client fires the call once when the post detail page mounts.

**Why over alternatives:** counting inside `GET /forum/posts/:id` (the first draft) misses opens served from the client's list cache (`initialData`, 5 minute `staleTime`) and would make a read endpoint write. Unique viewers forever (never counting a return visit) and a raw counter were rejected: the first ignores returning readers, the second is inflated by refresh. Per profile beats per IP because a profile follows the person across devices and a shared IP does not collapse offices or mobile carriers into one view. One row per pair, not per day, so the table does not grow with time.

**How to apply:** do not add side effects to `GET /posts/:postId` (recommendations and helpers call `forumModel.getPost`). Change the window only through `POST_VIEW_WINDOW_MS`. `/view` is also rate limited to one request per user per post per hour (`viewPostRateLimiter`): a counted view needs 24h anyway, so the limiter loses no views and only absorbs retries and repeated opens; the 24h window, not the limiter, is what prevents double counting. `migrate dev` wanted to reset the Neon dev database because old migrations were edited after being applied; the migration was written by hand and applied with `migrate deploy` instead.

---

## 18/10/2026 — AI texts: hard length limits per kind and language, from one table

**Problem:** the insight texts read like a report (weekly summary 41 to 58 words), and people in rehabilitation have little energy to read. The only limits were `MAX_CONTENT_LENGTH = 500` and `MAX_SENTENCES = 4`, far above what the landing page promises, and the prompts and the validator each held their own numbers.

**Decision (owner):** one `GeneratedTextKind` TS enum (not a Prisma enum, no migration) and one `TEXT_LIMITS: Record<kind, Record<'he'|'en', {minWords?, maxWords, maxChars, maxSentences}>>` in `src/constants/aiInsight/textLimits.ts`. `validateGeneratedText(kind, language, text)` enforces it; `PromptBuilder` writes its strict length line from the same table, so they cannot drift. 2 words and 15 chars over still pass. No fallback-shortening step; the existing one retry and static fallback stay. A plain-tone rule (everyday words, no statistics wording, one concrete point) joins every prompt. Numbers (he, words/chars): motivational 30/190, weekly/mood drop/bad day 35/220, progress 40/250, all 2 sentences; observation title 5 words, 1 sentence. English is about 30% looser and is a first try.

**Daily observation:** the first plan (15 to 20 words) was the title and description of the landing card together (measured 17 to 21 words combined today). The owner then said the title is limited separately, 4 or 5 words in Hebrew. The description limit (15 words he, 20 en) is an inference from the 15 to 20 words for the whole card, not an owner number.

**Why over alternatives:** a Prisma enum would need a migration for something never stored. Trimming an over-long reply in code would hide prompt problems and cut sentences badly. Separate constants per prompt is how they drifted.

**Measured (gpt-6.1-sol + gemini-3.1-flash-lite, 5 reps each, `eval-output/audit-shorter-v2`):** weekly 22 to 30 words (he), mood drop 24 to 29, motivational 18 to 25, progress 9 to 25, observation title 4 to 5 words; English within its limits; one English mood drop reply of 3 sentences was rejected by the validator (goes to the retry).

**How to apply:** change a limit only in `TEXT_LIMITS`; the prompt follows. A new AI text kind needs an enum member, a table row, and `kind()` on its `PromptBuilder`. After a prompt change run `scripts/eval-ai-models` (scenarios `*-he` / `*-en`) and read samples. Validation failures log the kind, size and reason (`Insight validation failed`, `AI progress summary failed validation`) so a prompt that overshoots shows up in the logs.

---

## 19/10/2026 — Check-in AI jobs: two attempts, 10 s apart (issue #65)

**Problem:** a failed job went straight back to `PENDING` and the same drain loop claimed it again, so every attempt could burn within seconds during a short outage.

**Decision (owner):** at most 2 attempts (one initial, one retry), with a fixed 10 s delay stored in a new `CheckInAiJob.runAfter` column. `claimNextJob` takes a `PENDING` job only when `runAfter <= now()`; a re-submit resets `attempts` to 0 and `runAfter` to a fixed epoch date (`CHECK_IN_AI_JOB_RUN_IMMEDIATELY`), so changed data is processed at once without reading a clock. The owner rejected three attempts: the AI fallback model and the static template already run inside a single attempt, so a job retry only covers infrastructure errors.

**Why over alternatives:** growing backoff (10 s, 30 s) was the first plan and was dropped with the third attempt. An in-memory delay in the worker loses the delay on restart and ignores other instances. The re-submit reset stays because the check-in rate limit (5 per user per day) already bounds it.

**How to apply:** change the attempts or the delay only in `src/constants/checkInAiJob.ts`. The migration must run before the new code is deployed (the claim and enqueue queries use `runAfter`); otherwise check-ins submitted in between get no job. `markJobRetry` writes `runAfter` with the database clock (`now() + delay` in SQL, issue #69) and a re-submit uses the epoch constant, so app and database clock skew cannot shorten or stretch the retry delay. Keep any new update of `runAfter` in SQL or on the epoch constant. The first-time insert in `enqueueJob` also sets the epoch constant explicitly, because Prisma fills `@default(now())` on the client with the app clock (issue #71).
**Follow-up 22/10/2026 (issue #72):** the stale takeover cutoff is also database-clock only. `claimNextJob(staleMs)` takes the window in ms and compares `lockedAt < now() - staleMs * interval '1 millisecond'` in SQL (both the pass that fails exhausted stale jobs and the takeover subselect), because `lockedAt` is written by the database clock; the worker no longer builds a `Date` from the app clock.

---

## 24/10/2026 — Check-in AI jobs: a periodic sweep re-queues missed and failed jobs (issue #70)

**Problem:** if the app starts before the `CheckInAiJob` migration, the job insert fails but the check-in is saved, so it never gets insights unless it is re-submitted. A job that used all its attempts is marked `FAILED` and was never retried.

**Decision (owner):** the worker runs a sweep at startup and every 5 minutes (`CHECK_IN_AI_JOB_SWEEP_MS`), `requeueMissedJobs` in `checkInAiJobModel.ts`. For check-ins created in the last 24 hours (`CHECK_IN_AI_JOB_SWEEP_LOOKBACK_MS`) it inserts a `PENDING` job where none exists (`ON CONFLICT ("checkInId") DO NOTHING`), and resets `FAILED` jobs whose `updatedAt` is older than 5 minutes (`CHECK_IN_AI_JOB_FAILED_RETRY_AFTER_MS`) to `PENDING` with `attempts` 0. `PENDING`, `RUNNING` and `DONE` jobs are untouched (a stale `RUNNING` job is already taken over by `claimNextJob` after 2 minutes). The job row timestamp decides, so there is no new column and no migration. `claimNextJob`'s stale-to-`FAILED` update and `finishJob` (used by `markJobFailed` and `markJobDone`) now write `updatedAt = now()` in SQL, so the 5 minute window starts when the job failed and app clock skew cannot shift it.

**Why over alternatives:** a periodic sweep also covers check-ins whose insert failed for any reason, not only the migration ordering; a one-off backfill at startup would not.

**Risks accepted:** a check-in whose job always fails is retried every 5 minutes for 24 hours; check-ins from before the migration within 24 hours get one job; one cheap query pair every 5 minutes per instance.

**How to apply:** change the interval, lookback or retry window only in `src/constants/checkInAiJob.ts`. All cutoffs are computed in SQL with the database clock, like the stale takeover (issue #72). Every path that sets a job to `FAILED` (`finishJob` behind `markJobFailed`, and the stale update in `claimNextJob`) writes `updatedAt` with `now()` in SQL, not through Prisma `@updatedAt`, which uses the app clock; any new such path must do the same.

---

## 29/11/2026 — Referral attribution: one `UserReferral` row per user, first touch wins

**Problem:** the owner shares links (a post, a message) and wants to know where each user came from, with the user id, to run statistics later. The existing launch funnel only tracks the opaque email token and has no link to `User`.

**Decision (owner):** a link may carry `?ref=<source>`, `utm_source` and `utm_campaign`; none is required, any mix is fine. The client sends what it finds to `POST /referral` once per visit, the server keeps it in an httpOnly cookie (90 days, JSON, validated again on read) and writes a `UserReferral` row when the first user is created: a guest, a signup, a guest upgrade or a Google sign-in that creates or converts an account (`src/lib/referralTracking.ts`). A guest is attributed at creation, because not every user passes through the guest step. A login to an existing account never records. `GET /referral/stats` (admin) groups by the three values with `guests`, `registered` and `verified` counts, optional `from`/`to`.

**Why over alternatives:** a separate table, not columns on `User`, keeps `User` small and lets the attribution grow (landing path and so on) without touching it; a cookie, not a request field, survives the Google redirect and the guest-to-account upgrade without the client sending anything at signup; first touch (upsert with an empty update) keeps the row stable; free labels with a pattern, not a fixed list, mean a new link needs no code change. It is separate from the launch funnel, which stays anonymous.

**Risks accepted:** the cookie holds the last link a visitor opened before the first user is created, so two links before signing up record the later one. The row is removed with the user (cascade), so stats lose deleted accounts.

**How to apply:** add a new tracked field in `captureReferralSchema`, the model and the migration together; stats are `referralModel.getStats` (raw SQL). The client side is `useRecordReferral` in the client repo.

---

## 01/12/2026 — Referral rows are never deleted (supersedes the cascade in the 29/11/2026 entry)

**Problem:** `UserReferral.userId` was the primary key with `ON DELETE CASCADE`, so the row went when its user went: the daily guest purge deletes an abandoned guest after the token lifetime plus a day, and an account purge deletes a real user, and each took the referral row with it. Stats then lost exactly the visitors the owner wants to see: people who arrived through a link and did not register.

**Decision (owner, "בכל מקרה לא מוחקים שום רשומה מהרפרלס"):** no referral row is ever deleted. The row gets its own `id`; `userId` is nullable and unique with `ON DELETE SET NULL`, so a purged user leaves the row behind with `userId` null. It holds no personal data, only where the visit came from and when. `getStats` uses a `LEFT JOIN` and reports a `deleted` figure for rows whose user is gone; they still count in `total`.

**Why over alternatives:** a daily counter table would drop the link to the user that the owner asked for in the first place; keeping the guests themselves longer would keep anonymous visitors' check-ins (health data) past the retention the privacy rules promise. Tracking every guest, with or without a link, and whether they registered, is a separate feature (see TODO, "User behavior tracking"), not an extension of this table.

**How to apply:** never add a cascade from `User` to `UserReferral`. A test in `src/__tests__/integration/referral.integration.test.ts` deletes a stale guest and an account and expects the row to stay.

---

## 03/12/2026 — Chat model keeps memories about the user

**Decision:** The chat model should keep memories about the user. A first version stores memory only; memory management is a later, separate part of the feature.

**Why over alternatives:** Bar: memory management is a whole feature; only the memory itself can be built initially.

**Source:** user, auto-recorded: "recorded by the session"

---

## 24/12/2026 — Check-in and its AI job are saved atomically

**Decision:** In pulse--server a check-in and its CheckInAiJob row are saved in one transaction, so a failed job save now fails the request (it used to be logged and ignored). AI results are written only in a transaction that first locks the job row and re-checks the claim; no transaction is held during the AI call.

**Why over alternatives:** A separate enqueue could leave stale insights with nothing to redo them, and a separate claim check let an old job overwrite newer insights. The database must enforce this because two server copies may run.

**Rejected:** Keeping the swallowed enqueue error and relying on the sweeper (it skips check-ins whose job is already DONE); an in-process lock.

**Source:** Implemented on fix/checkin-ai-races from the task's requirements; the fail-the-request consequence is pending Bar's review.
