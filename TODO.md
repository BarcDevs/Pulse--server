# TODO

## LAUNCH BLOCKERS (security audit 28/09/2026)

Details, file:line refs and decisions per id in `docs/SECURITY-AUDIT.md`.

All cleared 29/09/2026 (server `b308d17`, client `b62caa9` in production). Last item, prod
email, verified: startup log shows `Email transport ready (smtp.resend.com:465)` and a real
password reset (email -> code -> new password) worked end to end.

## CRITICAL

- **Replace the `bar-admin` IAM admin user (found 16/10/2026, owner handles it later, not a launch blocker).** It has AdministratorAccess and a long-lived access key (created 03/08/2026) stored on the dev machine, and the AWS CLI used by Claude sessions authenticates with it. Move admin access to IAM Identity Center (SSO, short-lived credentials), then delete the access key and the user. Keep root (MFA on, no keys) for emergencies and billing only. Deleting the user before SSO works would cut CLI access.

## NEXT SERVER SESSION (referral follow-ups, 01/12/2026)

- **Never delete a referral row (owner, 01/12/2026) — done and in production since 02/12/2026.** The row has its own `id`, `userId` is nullable and unique with `ON DELETE SET NULL`, and `getStats` counts rows without a user as `deleted`. The migration `20261201190000_user_referral_keep_rows` was applied by hand over SSM (after an RDS snapshot) because the deploy gate blocks any migration with `DROP`, then Deploy was re-run. Existing rows kept their data.
- **Referral at guest creation — verified in production on 02/12/2026.** A guest created with the `referral_source` cookie (`source = guest-check`) got its `UserReferral` row at creation; a guest created without the cookie got none. The `guest-check` row is never deleted (referral rows are kept).
- **Keep the two test guests (owner, 02/12/2026): do not delete them until real guests start coming in.** `28759963-805f-4b89-af48-db8eec416cf4` (no referral) and `0af7e2c6-dc32-419a-af66-b3ea3adeda48` (referral `guest-check`), created 02/12/2026 14:36 UTC, are kept so the future guests dashboard (see USER BEHAVIOR TRACKING) can be checked against known guests, and to see that no guest rows are missing. When real guests arrive, delete them by hand. The guest purge job no longer exists, so nothing removes them.
- **Remove `src/cli/referralStats.ts`, `src/lib/referralStatsReport.ts` and the `referral:stats` entry in `package.json`** once the admin app exists and reads `GET /referral/stats` (marked TODO). The tool is in `development` but not in the production image yet; it arrives with the chat release. Then, in production: over SSM on the server box, `docker exec pulse-app node src/cli/referralStats.js` (optional `--from=YYYY-MM-DD --to=YYYY-MM-DD`). Until then a read-only query through `docker exec -i pulse-app node -` with the `pg` module works (see how it was done on 01/12/2026: `pg` Pool on `DATABASE_URL`).

## USER BEHAVIOR TRACKING (owner's feature, planned 01/12/2026, not started)

A whole feature of its own, to learn how visitors behave so the app can be improved. Not part of the referral work: `UserReferral` does not grow into this (owner, 01/12/2026: the guests live in their own table).

- **A separate table of guests** that records every guest who arrives, with or without a referral link, and whether they registered in the end or not. The row must outlive the guest account, which used to be purged by the daily job `guestRetentionService`, together with its check-ins (health data); that job is removed (guests are never deleted). So it holds no personal data and has no cascade from `User`.
- **Abandoned guests are marked, not deleted (owner, 02/12/2026).** A guest who never completes signup stays as a row and shows as "abandoned" in the dashboard: that is how the owner learns someone came in and did not register. If a user deletes their account after registering, the account row goes and the link from the guest/referral record becomes `null` (the record stays). Needs the guests dashboard and the separate guests table above; today an abandoned guest is simply a `User` row with `isGuest = true`.
- **Reminder email (later, same feature).** A visitor who entered as a guest, or started registering, and did not finish gets an email after about 2-3 days: "we saw you did not finish registering, would you like to finish" or a question about why not. Owner's example wording starts "Hi <name>". A guest has no name and only a placeholder email, so this works only for someone who typed an email, which means capturing the email when the registration form is started. That capture is part of this feature.
- **Retention decision (owner, 01/12/2026).** Until the email exists, abandoned guests are purged as today. When it exists, a guest is deleted only 30 days after the reminder email was sent; the tracking row stays.
- **Open points to settle when planning:** privacy policy and consent wording for behavior tracking; which events beyond guest/registered (for example opened the save dialog, started the form, confirmed the email); table and column names; how stats read it next to `GET /referral/stats`.
- **Source material: the recording from Yonatan's session about this topic.** The owner will attach it here (a link or a file under `docs/`); read it before planning.

## HIGH (found 10/10/2026 by the model audit)

None open.

## DB PERFORMANCE FOLLOW-UPS (decided 03/10/2026, all done)

Why, evidence and the RDS read-only verification recipe: `.claude/db-optimization.md` (local) and
`decisions/database-and-performance.md`. Order was by value; the first two were chosen by the owner. All of them are done, see DONE.

## AI PROMPT QUALITY (found 09/10/2026 while generating demo feedback for the landing page)

Done (branch `fix/ai-prompt-quality`, merged into `development`):
- All prompts tell the model to say `מצב הרוח` (never `המצב רוח`), to avoid em/en dashes and
  typographic quotes, and to write activity names without a leading `ה` (`הליכה`, not `ההליכה`).
- The insight service now computes streak stats over all check-ins (`getCheckInDates` +
  `calculateStreaks`, dates only, one cheap query) and passes them as `metadata.stats` next to the
  7 latest check-ins. The streak is one line in the prompt: `Current streak: 18 days (best streak:
  24 days)`. The weekly prompt also gets total check-ins, average pain and today's check-in.
- A good check-in (mood 7 or more and pain 4 or less, `isGoodCheckIn`) now gets two insights: the
  usual baseline plus a `MOTIVATIONAL` one (skipped when the baseline already is `MOTIVATIONAL`,
  since `AIInsight` is unique per check-in and type). The dashboard already lists every insight of
  the latest check-in.
- `getLatestMood`, `extractRecentActivities` and `extractRecentNotes` choose the newest check-ins by
  date. Before, they assumed oldest-first while `getCheckIns` returns newest-first, so the prompts
  got the oldest activities and notes of the 7 check-ins and dropped the newest.
- The daily observation no longer hides patterns behind an earlier rule: `detectAllObservationTypes`
  lists every pattern that applies and `detectObservationType(checkIns, rotation)` shows one per
  day, rotating by days since epoch (the generic `checkin_consistency` stays a last resort, only
  when nothing specific applies).
- Tests added for all of the above.

Sanitising and output validation: done 13/10/2026 (see DONE).

## AI MODEL AUDIT: GPT-6.2-SOL (DONE 09/12/2026: audit run, check-in and chat defaults switched to 6.2, deployed; prod has no `OPENAI_MODEL` secret; `cached_tokens` works on 6.2 over Chat Completions, probe: 2917 of 2920 prompt tokens cached on a repeat call)

Result in `docs/AI-MODEL-AUDIT.md` (update 09/12/2026). The 50% discount ends 15/01/2027; after it 6.2 costs the same list price as 6.1 and stays about half the cost per request because of fewer output tokens. Chat still needs its own audit (`pulse--chat/TODO.md`). Original note: rerun the check-in audit (`docs/AI-MODEL-AUDIT.md`) comparing `gpt-6.2-sol` with the current primary `gpt-6.1-sol`. Why: 6.2 is a point release at the same list price, and OpenAI's mail to the owner says it is 50% off until 15/01/2027 (standard-tier text through the Responses or Chat Completions API, Codex excluded; not confirmed on OpenAI's public pages). Not covered by any source: Hebrew quality, instruction following, tone, latency. Also check `cached_tokens` on our Chat Completions calls (one vendor test found the top-level `instructions` field of the Responses API not cached on 6.2). The chat audit (today or tomorrow) already includes 6.2; this one for check-in can wait.

## WRAP DIRECT VENDOR DEPENDENCIES (found 10/12/2026 in a provider-abstraction review)

AI providers already sit behind `AIProvider` + `ProviderFactory`. These three call the vendor library directly, against the Dependency Inversion line in `CORE_RULES.md`:
- [ ] Email: `src/utils/emailSender.ts` uses `nodemailer` directly. Add an `EmailSender` abstraction with a nodemailer implementation, injected into the services that send mail, so tests use a fake and a provider swap (SES, Resend) touches one file.
- [ ] Queue: `src/lib/queue/broker.ts` and `publisher.ts` use `amqplib` directly (`ChannelProvider` only injects a channel). Add a `JobPublisher` abstraction that services depend on; keep amqplib inside its implementation.
- [ ] DB: services reach Prisma through the model layer (MVC). Decide first whether the model layer already counts as the wrapper; if yes, write that down in `decisions/` and close this item instead of adding repository interfaces.

---

## K3S ON THE EXISTING EC2 (decided 07/12/2026, after RAG)

- [ ] Run k3s on the existing EC2, built as part of the microservices move, right after RAG.
  Check free memory and the blue/green deploy flow on the box before installing.

## DONE

- **Shorter, plainer AI texts** (done 18/10/2026, branch `feat/shorter-insights`). One `TEXT_LIMITS` table
  (kind x language: words, chars, sentences) drives both the prompt length line and
  `validateGeneratedText`; 2 words / 15 chars of tolerance; plain-tone rule in every prompt. Replaced
  `MAX_CONTENT_LENGTH` / `MAX_SENTENCES`. Eval before/after: weekly summary 41-58 words -> 22-30 (he),
  mood drop 39-55 -> 24-29, observation title 8 -> 5 words. See `decisions/feature-design.md` (18/10/2026).
- **H6 account cleanup: nothing to clean** (checked 13/10/2026, read-only SSM as `pulse_app`). Prod has 2 users, none with
  `emailVerifiedAt` set and no Google id (the only verified-looking path left is the 1 Google account), so no row needed its
  `emailVerifiedAt` cleared. No prod write was made.
- **`pg_stat_statements` enabled** (done 13/10/2026, branch `chore/pg-stat-statements`, applied to Neon dev, RDS gets it on
  the next deploy). Migration `20261013180000_enable_pg_stat_statements` is `CREATE EXTENSION IF NOT EXISTS`. No parameter
  group change and no reboot: RDS `default.postgres17` already preloads it (`shared_preload_libraries =
  pg_stat_statements,pg_tle`, checked read-only 13/10/2026 on `pulse-db`). After the deploy, query it as `pulse_admin` or grant
  `pg_read_all_stats` to a read role: `SELECT query, calls, mean_exec_time FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 10;`.
- **Cursor pagination for posts and replies** (done 13/10/2026, branch `perf/cursor-pagination`; server side, additive).
  `GET /forum/posts` and `GET /forum/posts/:postId/replies` accept an optional `cursor` (the id of the last item the client
  has) that replaces `page`, and every paged response carries `pagination.nextCursor`. Sorting got a fixed `id` tie-break
  so pages are stable, and `Post(createdAt desc, id desc)` replaced the single `createdAt` index (migration
  `20261013160000_post_created_at_id_index`). `cursor` is rejected with `page` or with `hot`/`popular`, and a missing cursor is a 404. `page` still works, so nothing breaks and the client can adopt cursors whenever it likes (infinite
  scroll); in cursor mode `hasMore` means "the page came back full". `total` is still counted. Contract in `docs/API.md`.
- **AI output sanitised, and regenerated once when invalid** (done 13/10/2026, branch `fix/ai-output-sanitize`).
  `sanitizeGeneratedText` (`validationHelpers.ts`) turns spaced em/en dashes into a comma, joining ones into a hyphen and
  curly quotes into straight ones; it runs on every stored AI text (insights, daily observation, progress summary) before
  validation. `generateInsight` now asks again once when a reply fails validation (length, sentence count, diagnostic
  language) before using the template; the providers' own retry still covers API errors. Not done, on purpose: checking a
  claim against the data ("mood rose to 8", "almost without a break" for an unbroken streak). That needs a per-claim parser
  that does not exist, a numeric whitelist would reject legitimate streak and count mentions, and the prompt rule
  (`NO_SCORES_RULE`, no scores) already removed the score quotes in the audit. A bad claim still reaches the user at a low
  rate; the fix would be to stop sending free text for facts the server already knows.
- **Purge job index and `getProfileInteractions` cap** (done 13/10/2026, branch `perf/db-small-followups`). Migration
  `20261013140000_add_user_deleted_at_index` adds `User_deletedAt_idx` (a plain index, not partial: Prisma cannot express
  a `WHERE` on an index, so a partial one would show as drift on every `migrate dev`; applied to Neon dev, RDS gets it on
  the next `migrate deploy`, and it passes the redeploy gate). The default branch of `getProfileInteractions` now returns
  the newest 1000 liked/saved ids (`MAX_PROFILE_INTERACTION_IDS`); a user past 1000 would see older likes unmarked.
- **Reply totals come from the stored `replyCount`** (done 13/10/2026, branch `perf/post-list-reply-count`). Post lists,
  the post detail and recommendations no longer join replies against their authors: `withReplyCount` (`postQuery.ts`)
  fills `_count.replies` from `Post.replyCount`, and the `unanswered` filter is `replyCount = 0`. Decision: replies of
  accounts pending deletion DO count (they stay in the thread only once the account is purged), so for the grace period
  a post can show a total one higher than the replies visible. Response shape is unchanged, no client change.
- **Profile lookup cached** (done 13/10/2026, branch `perf/cache-profile-lookup`). `profileModel.findProfileContext` keeps
  `{ id, timezone }` per user in `lib/cache/profileContextCache.ts` for 30 s (cap 10,000 entries, misses never cached) and
  `updateProfile` invalidates it. `getProfileContext` and both `getProfileIdForUser` use it. `getProfileByUserId` (the full
  profile, with `anonymousParticipation`) is untouched. Another instance can serve an old timezone for up to 30 s.
- **Post views counted** (done 13/10/2026, merged into `development`, not pushed). New `PostView(profileId, postId,
  lastViewedAt)` table and `POST /forum/posts/:postId/view`: one counted view per profile per post per rolling 24h,
  author skipped, `Post.views` incremented only when counted, no backfill. The client calls it on post detail mount
  because it serves posts from the list cache and often makes no GET. Design and why: `decisions/feature-design.md`.
- **Prompt builders modularised, one shared rules module** (done 12/10/2026, branch `rfc/prompt-builders`, not yet
  merged). Every prompt now lives in `src/lib/prompts/` as `<Name>PromptBuilder.ts` class (mood drop, motivational, weekly
  summary, observation, progress insight, check-in feedback). Each extends the abstract `PromptBuilder`, whose `build()`
  always assembles role, language rules (`languageInstruction`), body and output rules, so a prompt cannot skip them; shared
  pieces live in `sharedInstructions.ts`. Call sites use `new XPromptBuilder().build(input, language)`. The progress and feedback prompts now carry
  the language and no-dashes rules, and the progress summary gets the user's language (`resolveSummary` takes it; before,
  Hebrew users got English). The feedback prompt is exported and the audit imports it instead of the copy. Behaviour
  change to know: the feedback prompt's `Language: he` line became the full language instruction. Still open: the
  audit has not been rerun on the changed progress and feedback prompts.

- **`GoogleAIProvider` stored replies that ended with `finishReason=MAX_TOKENS`** (fixed 12/10/2026, branch
  `fix/google-max-tokens-guard`, merged into `development`). It now throws on `MAX_TOKENS` (logging `thoughtsTokenCount`), like the
  Anthropic and OpenAI providers, so a cut-off fallback reply falls through to the template instead of being stored.
  Google is only the fallback in prod, but a fallback runs exactly when the primary failed. Cause of the 79-character
  prod insight on 10/10/2026: `google-pro` ended with `MAX_TOKENS` after thinking used the output budget.

- **A superseded check-in AI job could overwrite newer insights** (fixed 12/10/2026, branch `fix/superseded-ai-job-writes`,
  merged into `development`). The worker passes a `canWrite` guard (`jobModel.holdsClaim`: status `RUNNING` and `lockedAt` equal to
  the claim token) into `generateInsightForCheckIn` and `generateRecommendationsSafely`, which check it right before each
  insight, intervention and recommendation-snapshot write and drop the result with a warning when the claim is gone.
  The check and the write are two statements, so a sliver of a race remains, but the old window was the whole AI call.

- **Activity names reached the AI prompts as raw English slugs** (fixed 11/10/2026, branch `fix/localized-activity-names`,
  merged into `development`). Hebrew feedback said `walking` instead of `הליכה`. `localizeActivity` (`src/lib/activityLabels.ts`)
  maps a slug to its label from a new `activities` map in `src/locales/en.json` and `he.json` (the client's
  `checkIn.activities.default` labels plus `yoga` and `medical`); custom activities pass through unchanged. Used by the
  insight prompts (recent and top activities) and the daily observation (prompt and template). The server keeps its
  own copy of the labels: when the client adds a default activity, add it to both server locale files.

- **Check-in returns first, AI feedback is generated afterwards** (done 11/10/2026, branch `feat/checkin-async-ai`, not
  yet deployed; client `feat/checkin-async-insights` must ship after the server). `POST`/`PATCH /check-in` store the
  check-in and queue a `CheckInAiJob` row; a worker started with the server claims jobs (`FOR UPDATE SKIP LOCKED`),
  runs insights and recommendations, retries up to 3 times, and takes over a `RUNNING` job after 2 minutes (dead
  worker). Every check-in carries `insightsStatus: 'pending' | 'ready'`; the client polls `GET /check-in?limit=1`.
  Verified end to end 11/10/2026 against a throwaway Postgres with real AI keys: POST in ~80 ms, insights ready ~3 s
  later, same-day re-submit re-queues, stale-job takeover works. Deploy needs `prisma migrate deploy` on RDS
  (migration `20261011120000_add_check_in_ai_job`). SQS and socket push are in `scaling-todo.md`.

- **`countSentences` counted decimals as sentence ends, so AI progress summaries were rejected** (fixed 10/10/2026,
  `c197afe` on `development`, not yet redeployed). It now counts only periods followed by whitespace or the end of
  the text; 7 new tests including the real audit reply. The audit found 41 of 45 progress replies failing the
  prod check on this alone. The prod log could not confirm the effect: the container (up since 09/10 22:07 UTC)
  had no progress-summary lines at all. After the redeploy, search the log for `AI progress summary failed validation`.
- **`OpenAIProvider` stored replies cut off at the token limit** (fixed 10/10/2026, `afaf064`): it now throws on
  `finish_reason=length`, like `AnthropicProvider`. The Google equivalent was fixed 12/10/2026 (see below).
- **Insights said "your mood is 8" / "your pain stays around 3"** (fixed 10/10/2026, `NO_SCORES_RULE` in
  `insightsPrompts.ts`, used by the mood-drop, motivational and weekly prompts). Checked by the audit session:
  8 runs per prompt on `claude-sonnet-5`, Hebrew, 0 of 24 replies quoted a score with the rule, against 7-8 of 8
  (mood drop), 4 of 8 (motivational) and 8 of 8 (weekly) without it; same on 14 other models. No validator needed.
- **A prod `MOTIVATIONAL` insight was stored cut off mid-sentence** (found 10/10/2026, 79 characters). Cause
  confirmed from the prod log: Anthropic returned 401 (stale key), the chain fell to `google-pro`, which ended with
  `finishReason=MAX_TOKENS` and `GoogleAIProvider` stored it. The open fix is the Google guard in HIGH above. The
  `stop_reason=max_tokens` guard added to `AnthropicProvider` here was not the cause and is a safeguard only, since
  Anthropic left the prod chain.
- **Prod AI chain moved to `gpt-6.1-sol` primary with `gemini-3.1-flash-lite` fallback** (10/10/2026, `b03c6d4`):
  Anthropic and `google-pro` left the chain, `openaiModel` default is `gpt-6.1-sol`, and the chain logs a warning
  when it skips a provider for a missing key (`3282657`). Prod checked: no env overrides on the container, the
  OpenAI and Google secrets match the audited keys. Decisions in `decisions/ai-and-rag.md`.
- **Repeatable AI model audit** (10/10/2026): `scripts/eval-ai-models/`, process and results in
  `docs/AI-MODEL-AUDIT.md`, how to add scenarios for a new AI pipeline in `workflow/05-adding-ai-pipeline.md`.
- **Monitor agent for production errors** (built by the `aws-monitor` session; first commit e3e764c on 29/09/2026,
  last change 09/10/2026; resolved in this list 10/10/2026). Scripts in `scripts/monitor/` (`pull-prod-logs.sh`,
  `checkpoint.ts`, `filterSince.ts`, `processLogs.ts`), recorded fixes in `docs/prod-errors/`.
