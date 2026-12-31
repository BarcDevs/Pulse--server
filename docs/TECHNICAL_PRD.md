> **Sync reminder**: On every update to this file, re-sync to [Notion](https://www.notion.so/Pulse-technical-PRD-3599e15469d280aa940cd64b53b46d38) via:
> ```bash
> ~/.local/bin/notion-update 3599e15469d280aa940cd64b53b46d38 write "$(cat docs/TECHNICAL_PRD.md)"
> ```

# Pulse — Technical Product Requirements

**Version**: 0.10 POC
**Last Updated**: 2026-12-31
**Owner**: @BarcDevs
**Repository**: Full-stack — server (`Pulse--server`) + client (`Pulse--client`)
**Notion**: [Technical PRD — Pulse](https://www.notion.so/Pulse-technical-PRD-3599e15469d280aa940cd64b53b46d38)

---

## Executive Summary

Pulse is a recovery support platform for patients transitioning from hospital or clinical care back home. The core value proposition is providing structure, visibility, and emotional support during recovery through daily check-ins, trend analytics, and community connection. The product is Hebrew first, right to left (`Profile.language` defaults to `he-IL`); English is the second language.

The platform centers on a single daily check-in ritual designed to encourage consistency and generate meaningful trend data for supportive insights.

---

## Product Vision

Recovery requires structure and visibility to maintain momentum.

Patients leaving clinical care face a critical gap: the loss of daily medical oversight and structured routine. Between appointments, motivation declines, progress becomes invisible, and recovery drifts without reinforcement.

Pulse fills this gap by creating:
1. A daily behavioral anchor (the check-in ritual)
2. Objective visibility into personal trends (charts and analytics)
3. Early detection of disengagement (pattern analysis)
4. Emotional support from a community of peers (forum and interaction)

---

## Problem Definition

### Current State
Patients transitioning from hospital/clinical care lack:
- **Structure**: No daily reinforcement of recovery goals
- **Visibility**: Progress is invisible day-to-day; hard to feel momentum
- **Support**: Limited emotional connection during vulnerable recovery phases
- **Early Warning**: No way to detect when engagement or progress is declining

### Desired State
Patients have:
- Daily accountability through a structured check-in ritual
- Clear visualization of personal recovery trends
- Early detection system to identify motivation drops
- Connection with others experiencing similar journeys

---

## Target Users

**Primary**: Patients (18+) recently discharged from hospital/clinical care
- Post-surgical recovery
- Post-hospitalization recovery from acute illness or mental health episodes
- Chronic condition management during recovery transitions

---

## Core User Flows

### Flow 1: Logged-Out User
```
Landing Page → Sign Up / Log In → Email verification → Home
```

### Flow 1b: Guest Check-In (Logged-Out, No Account)
```
Public check-in route → POST /auth/guest → Check-in → Chart + AI insight → Save prompt (email + password) → POST /auth/guest/upgrade → Email verification
```
A guest is a server-side anonymous user (`isGuest`). It can only check in and see the result; the rest of the app stays behind a real login. Upgrading converts the same row, so the check-ins carry over. Limits: 3 check-ins per guest, AI insights for the first submission only, guests older than the token lifetime plus one day are purged (8 days in production), and a guest never gets the AI weekly summary.

### Flow 2: Check-In (Logged In)
```
Home (CTA: "Check In Today") → /check-in/new → Form → Submit → /progress
```
`/check-in/new` is the only check-in page; `/check-in` and `/daily-checkin` redirect to it.

### Flow 3: Check-In Form Fields
- Mood score (1-10 slider)
- Pain level (1-10 slider)
- Energy level (1-10 slider, optional; used in AI insights, progress summaries, the daily observation, recommendation trend and the chat summary; a missing value means not reported; no intervention (support message) rule uses it)
- Activities (multi-select with recent suggestions)
- Notes (optional text area)

### Flow 4: Check-In Submission Behavior
```
1. User submits form
2. Client sends POST /api/{version}/check-in
3. Server upserts: creates new check-in (201) or updates today's existing one (200)
4. On success: Redirect to /progress
```

No 409 conflict handling needed — the API handles same-day updates transparently.

### Flow 5: Dashboard
```
Check-In Overview → Mood/Pain Charts → Check-In History → Community Forum
```

---

## Check-In Model & Constraints

### Rule: One Primary Check-In Per Day
- Users can create one check-in per calendar day
- If submitted multiple times same day, the entry is updated (not duplicated)
- Timezone-aware (user's local timezone)

### Backend Behavior

**POST /api/{version}/check-in**
- Upserts today's check-in: creates if none exists, updates if already submitted today
- Request body: `{ moodScore, painLevel, energyLevel?, activities, notes }`
- Response (201): new check-in created — `{ message: string, data: CheckIn }`
- Response (200): existing check-in updated — `{ message: string, data: CheckIn }`

**PATCH /api/{version}/check-in**
- Explicitly updates today's check-in (partial update, at least one field required)
- Returns 404 if no check-in exists for today — use POST to create
- Request body: `{ moodScore?, painLevel?, energyLevel?, activities?, notes? }`
- Response (200): `{ message: string, data: CheckIn }`

**GET /api/{version}/check-in**
- Fetches the latest check-ins
- Returns array of check-ins with insights included
- Query params: `?limit=N` (1-100). A `from`/`to` date range is future work, added when a screen needs it
- Response (200): `{ message: string, data: CheckIn[] }`

**GET /api/{version}/check-in/stats**
- Aggregate statistics for dashboard
- Returns mood/pain averages, streak data, etc.
- Response (200): `{ message: string, data: Stats }`

### Check-In Data Structure

```typescript
{
  id: string
  userId: string
  checkInDate: Date          // Date only, not time
  moodScore: number          // 1-10
  painLevel: number          // 1-10
  energyLevel?: number | null // 1-10
  activities: string[]       // Array of activity names
  notes?: string
  createdAt: Date
  updatedAt: Date
  insights?: Insight[]       // AI-generated insights
}
```

---

## Feature Specifications

### 1. Daily Check-In Form
- Mood scale: 1-10 slider
- Pain level: 1-10 slider
- Activities: Multi-select with quick-action suggestions (the server's most frequent activities)
- Notes: Optional text field (up to 500 characters)
- Smart save: POST upserts (creates or updates same-day entry); use PATCH for explicit partial update
- Form validation with error feedback

### 2. Activity Suggestions
The quick-action chips come from `topActivities` in `GET /api/{version}/check-in/stats`, so the server ranks them. Custom activity entry is allowed.

### 3. Dashboard & Charts
- Check-in stats summary (streak, averages, total check-ins)
- Line chart: mood score over time (default: last 30 days)
- Line chart: pain level over time
- Check-in history list with expandable entries
- Progress insights section (7-day comparison with trend label)
- Recovery goals widget (active goals, milestone progress)

### 4. AI Insights

Two distinct AI insight surfaces:

**Per-Check-In Insights** — generated right after each check-in submission, by a background job (the request returns first; `insightsStatus` tells the client when to stop polling):
- `mood_drop_alert`: Latest 3 mood scores strictly decreasing — early disengagement signal
- `motivational`: Streak < 2 days — encouragement for new or inconsistent users
- `weekly_summary`: ≥ 5 check-ins AND streak ≥ 2 — progress summary for established habit
- `bad_day_support`: rule-based support message for a bad day (not AI-generated)

A good check-in (mood ≥ 7 and pain ≤ 4) gets two insights: the baseline one and a `motivational` one. Other check-ins get one baseline insight.

**Text length** — AI texts are short and plain on purpose (users in rehabilitation have little energy to read). Each kind has a per-language word, character and sentence limit in one table (`TEXT_LIMITS`), used both to write the prompt and to validate the reply (2 words / 15 chars of tolerance; one regeneration, then the static fallback). Two sentences for insights and the progress summary; the daily observation title is at most 5 words (Hebrew) and its description 15 words.

**Daily Observation** — cached AI-phrased observation, refreshed once per day, shown on the dashboard. When several patterns apply they take turns by day, with no priority between them; `checkin_consistency` is used only when nothing else applies. Future (not built): rank the patterns in code and show up to 3 on the card.
- `activity_consistency`: ≥ 3 of last 5 check-ins include at least one activity
- `pain_improvement`: Average pain last 5 check-ins < average pain previous 5 check-ins
- `energy_improvement`: Average energy of the last 5 check-ins that reported it > average of the 5 before them
- `better_days_pattern`: ≥ 3 of last 5 check-ins have mood ≥ 7 AND pain ≤ 4
- `mood_stability`: Mood range ≤ 2 across last 5 check-ins
- `streak_consistency`: Current streak ≥ 5 consecutive days
- `checkin_consistency`: ≥ 10 lifetime check-ins (engagement fallback)

**Constraints**:
- Insights are explicitly labeled as AI-assisted and supportive, not medical advice
- Generated from aggregate patterns, not individual data points
- AI generation falls back to static templates if every model in the provider chain fails
- Per-check-in insight prompts and the chat assistant include the user's recent check-in notes only after the user agrees (`shareNotesWithAI` on the profile, default `false`; changed from opt-out on 24/11/2026). The client asks on the check-in and chat screens until the user says yes or "no, don't remind me again" (`aiNotesPromptDismissed`); a plain "no" asks again next time. Without consent the notes are left out of the prompt, while local pattern analysis still uses them
- Clearly distinguished from clinical guidance

### 5. Check-In History
Timeline view of past check-ins:
- Date, mood, pain, activities summary
- Expandable to view full entry
- Filtering by date range is future work

### 6. User Profiles
Profiles include:
- Bio (up to 500 characters)
- Location (broad region, no coordinates)
- Timezone (IANA format; defaults to `Asia/Jerusalem` if unset; used for check-in date resolution and daily observation cache expiry)
- Image (avatar URL)
- Health interests and activity preferences (lists of slugs stored on the profile, saved with `PATCH /profile`)
- `dateOfBirth`, `recoveryType`, `careProvider` (optional)

Profile is a separate entity from User — auto-created on signup. Identity fields (name, role) stay on User; presentation fields (bio, image, timezone) live on Profile.

### 7. Community Forum
- Post creation (title, body, optional tags)
- Nested replies
- Voting per post/reply
- User profiles visible on posts
- Tag-based filtering
- Post/reply editing and deletion (by author or admin)
- Signed-in users only: every forum endpoint, reads included, requires a session
- Posts and replies can be anonymous (`isAnonymous`, on by default); body up to 10,000 characters
- Sharing a post (`POST /posts/:postId/share` counts it)

### 8. Installable App (PWA)
- Client-only: no new endpoints, data or server behavior
- Web app manifest with name, theme color and 192/512/maskable icons; standalone display
- Minimal service worker that caches nothing (no signed-in page or API response is stored); production only
- Install dialog for signed-in phone users: Install button on Android/Chrome, Add to Home Screen steps on iOS; hidden once installed, snoozed 14 days after dismissal (one localStorage key, disclosed on the Privacy page)

### 9. Other Screens
- Progress page with the energy chart
- "What's new" popup (changelog)
- Accessibility menu and statement
- `/start` and the landing page
- Bug report with an optional screenshot
- Admin launch funnel view

---

## System Architecture

### High-Level Data Flow
```
React Frontend (Next.js App Router + TanStack Query)
    ↓
React Context (Auth state) + TanStack Query (Server state)
    ↓
Axios API Client (with CSRF interceptor)
    ↓
Express Backend (/api/{version} routes)
    ↓
PostgreSQL (via Prisma ORM)
    ↓
AI provider APIs: OpenAI, with a Google fallback (insights and chat)
```

### Chat (AI assistant)

A separate Python service (`pulse--chat`) owns chat logic, LLM calls and chat history (its own database). The Node server stays the only public door: it authenticates the user, forwards REST calls to the chat service over the private network (M2M key + user id), and pushes reply events to the browser over a WebSocket (`/api/{version}/chat/ws`) fed by Redis Pub/Sub channel `chat:user:{userId}`. Registered users only; the chat is live, with conversation history, rename and delete. Details: README "Chat" and `pulse--chat/docs/chat-contract.md`.

### Frontend Architecture
- **Framework**: Next.js 16 with App Router (file-based routing with layout groups)
- **State**: React Context (auth state) + TanStack Query (server state caching)
- **UI**: React 19 with shadcn/ui components and Radix UI
- **Styling**: TailwindCSS 4 + custom CSS variables
- **Forms**: react-hook-form + Zod validation
- **API Client**: Centralized Axios instance with automatic CSRF interceptor
- **Analytics**: Sentry for error tracking

### Backend Architecture
- **Server**: Express.js with middleware (auth, validation, error handling)
- **Database**: PostgreSQL with Prisma ORM
- **Auth**: JWT in HTTP-only cookies + CSRF tokens
- **Async Jobs**: `CheckInAiJob` table in PostgreSQL, worker started with the server (`src/services/checkInAiWorker.ts`), atomic claiming with `FOR UPDATE SKIP LOCKED`, two attempts with a 10 s retry delay (`runAfter`); a sweep every 5 minutes re-queues check-ins of the last 24 h that have no job or a job `FAILED` for over 5 minutes; SQS and socket push are planned for scale (`scaling-todo.md`)
- **Caching and rate limits**: Redis through `ioredis`, switched on by `REDIS_HOST` (empty means off). Every rate limiter keeps its counter in Redis under its own prefix and counts in memory while Redis does not answer; the profile read (`findProfileContext`) goes through a cache-aside helper (`src/lib/redis/cache.ts`) with a required expiry on every key and a fallback to Postgres. Redis runs as a container capped at 100 MiB with `allkeys-lru`, so every key must be able to be lost.
- **Job queue (optional)**: `JOB_BACKEND=rabbitmq` sends the check-in AI job through RabbitMQ (`src/lib/queue/`, `src/services/checkInAiQueueService.ts`): publish with broker confirmation after the check-in is saved (not awaited), a consumer that acknowledges after the work with a retry queue and a dead-letter queue, and a sweeper that publishes rows the broker never got. The `CheckInAiJob` row stays the record (new column `publishedAt`). Default `postgres` keeps the polling worker above.

---

## Data Model Overview

### Core Entities

**User** (identity + auth)
```
id, email, hashedPassword, firstName, lastName, username, googleId?,
role, createdAt, active, isGuest, deleted_at
```

**Profile** (presentation + personalization — 1-to-1 with User, auto-created on signup)
```
id, userId, image?, bio?, location?, timezone (IANA, defaults to Asia/Jerusalem),
theme, language, lastCheckInAt?, dateOfBirth?, recoveryType?, careProvider?,
healthInterests (string[]), activityPreferences (string[]), shareNotesWithAI
```

**CheckIn**
```
id, userId, checkInDate (DATE only, not datetime), moodScore (1-10),
painLevel (1-10), energyLevel? (1-10), activities (string[]), notes?, createdAt, updatedAt?
```
Unique constraint: `userId + checkInDate` — one check-in per user per calendar day.

**Insight** (per-check-in AI insight)
```
id, userId, checkInId, type (mood_drop_alert | motivational | weekly_summary | bad_day_support),
content, generatedAt
```

**DailyObservation** (cached daily AI observation — separate from per-check-in insights)
```
id, userId, type (activity_consistency | pain_improvement | energy_improvement | better_days_pattern |
mood_stability | streak_consistency | checkin_consistency),
observation, supportiveDescription, icon, generatedAt, expiresAt
```

**RecoveryGoal**
```
id, profileId, title, description?, category (physical | mental | lifestyle),
isPrimary, status (active | paused | completed | abandoned),
targetDate?, progress (0–1), createdAt, updatedAt
```

**GoalMilestone**
```
id, goalId, title, description?, order, status (active | locked | completed),
completedAt?, createdAt, updatedAt
```

**Post** (forum)
```
id, userId, title, body, category, tags (string[]), views, createdAt, updatedAt
```

**Reply** (forum)
```
id, postId, userId, body, createdAt, updatedAt
```

**PostLike / ReplyLike** (forum engagement)
```
userId, postId/replyId
```

**PostView** (forum, one row per profile and post)
```
profileId, postId, lastViewedAt   -- PK (profileId, postId)
```

**Tag** (forum)
```
id, slug, label (en, he?), description?
```

**Other entities**
- `CheckInAiJob`: background AI job of a check-in
- `PostRecommendation`: posts suggested after a check-in
- `PostEmbedding`: vectors of post chunks, for retrieval
- `PostRiskAssessment`: risk flag of a post
- `SupportTicket`: support and bug reports
- `ChangelogEntry`: "what's new" items
- `IdempotencyKey`: protects repeated creates
- `PendingChatErasure`: chat history still to be erased for a deleted account

---

## API Interaction Model

**Repeated creates:** post, reply, goal, milestone and support requests accept an optional `Idempotency-Key` header. The key is saved with the created resource in one transaction, so a resent form creates nothing new. Keys are per user and operation and kept 24 hours.

### Base URL & Response Format

```
Base URL: http://localhost:3000
API Prefix: /api/{version} (from the required SERVER_API_VERSION env var, no default; production uses v2)
```

**Success Response**:
```json
{
  "message": "Operation successful",
  "data": { /* typed response */ }
}
```

**Error Response**:
```json
{
  "message": "Post not found! please check your inputs and try again!",
  "error": [
    {
      "statusType": "Not Found",
      "statusCode": 404,
      "code": "NOT_FOUND",
      "params": { "resource": "Post" },
      "error": "Post not found! please check your inputs and try again!"
    }
  ]
}
```

Server stays language-agnostic — `message`/`error[].error` are always English (logs/Swagger/dev
fallback only). `error[].code` is a stable, client-facing code the client uses to drive its own
translation table; `params` carries interpolation values (e.g. which resource was missing). Codes
are fixed per error-factory method, not per resource, so the client's translation table doesn't
grow every time a new resource type is added server-side. Full code list and shape:
[`README.md` → Error Responses](../README.md#error-responses).

### Auth Endpoints — /api/{version}/auth

**POST /login** — `{ email, password, remember? }` → 200 User + sets cookies

**POST /signup** — `{ email, password, firstName, lastName, username? }` → 201 User

**POST /guest** — Public, no CSRF, 10/hour — creates or reuses an anonymous guest session → 201/200 `{ user (isGuest: true), _csrf }` + cookies; 409 if the cookie is a real account

**POST /guest/upgrade** — Guest session + CSRF — `{ email, password, firstName?, lastName?, username? }` → 200 `{ user (isGuest: false), _csrf }`, same user row, new cookies, no email sent (same unverified state as signup); 403 if not a guest, 409 if email/username taken

**GET /google/callback** — with a valid guest cookie, a brand-new Google identity converts the guest row (same row, `isGuest: false`, check-ins kept, `registered` attribution); an existing Google or verified-email account wins and the guest is left to the purge

**GET /google** — Redirect to Google OAuth consent screen (no auth required)

**GET /google/callback** — OAuth code exchange; finds/creates user; sets cookies; redirects to client

**GET /refresh** — Regenerate CSRF token → 200 `{ _csrf }`

**GET /me** — Current user + profile (includes `isGuest`) → 200 User

**POST /logout** — CSRF — Clear cookies → 200

**POST /accept-terms** — Auth + CSRF — records acceptance of the terms and privacy policy

**POST /reminders/unsubscribe** — Public, by token — stops reminder emails

**GET /forgot-password/:email** — Send OTP to email → 200 (always, to prevent enumeration)

**POST /confirm-email** — `{ email, OTP }` → 201 User (confirms OTP, activates account)

**POST /change-email** — Auth + CSRF — `{ newEmail, password }` → 200, sends OTP to new address

**POST /confirm-email-change** — Auth + CSRF — `{ OTP }` → 200, atomically updates email

**POST /verify-reset-code** — `{ email, userOTP }` → 200 (checks the code without consuming it; wrong code counts toward the attempt limit; unknown email gets the same 400)

**PUT /reset-password** — `{ email, newPassword, userOTP }` → 200 User

### Check-In Endpoints — /api/{version}/check-in

**POST /** — Upsert today's check-in
```
Request: { moodScore: 1-10, painLevel: 1-10, energyLevel?: 1-10, activities: string[], notes?: string }
Response 201: new check-in created
Response 200: existing check-in updated (already submitted today)
```

**PATCH /** — Partial update on today's check-in (at least one field required)
```
Request: { moodScore?, painLevel?, energyLevel?, activities?, notes? }
Response 200: updated CheckIn
Response 404: no check-in for today (use POST to create)
```

**GET /** — Fetch check-ins (auth required)
```
Query: ?limit=N (1-100)
Response 200: CheckIn[] with insights[]
```

**GET /stats** — Aggregate stats
```
Response 200: { totalCheckIns, averageMoodScore, averagePainLevel, averageEnergyLevel (number | null), topActivities, currentStreak, longestStreak }
```

**GET /progress-insights** — AI-phrased 7-day vs previous-7-day comparison
```
Response 200: { summary, trend (improving|declining|stable|mixed), highlights, period, metadata }
Cached 10 minutes per time window. Falls back to static template if AI fails.
```

### Chat Endpoints — /api/{version}/chat

Registered users only; the server forwards each call to the chat service.

- **POST /messages** — send a message
- **GET /conversations** — list conversations
- **GET /conversations/:conversationId/messages** — conversation history
- **POST /conversations/:conversationId/continue** — continue a reply
- **PATCH /conversations/:conversationId** — rename
- **DELETE /conversations/:conversationId** — delete
- **WS /ws** — reply events

### Support Endpoints — /api/{version}/support

**POST /contact** — Public (optional auth, no CSRF), 5 req/15min/IP — `{ topic, message, email? }` → 200 `{ message: 'Support message sent' }`. `topic` is one of account/billing/technical/privacy/careTeam/feedback/other; `message` 1-2000 chars; `email` required when logged out (a signed-in user's account email is used instead). The message is first stored as a `SupportTicket` (`topic`, `message`, `senderEmail`, optional `userId` with `onDelete: SetNull`, `status` NEW/ANSWERED/CLOSED, `createdAt`, `updatedAt`, `closedAt`; replies in `SupportTicketReply`), then delivered via `sendEmail` to `SUPPORT_EMAIL` (default `support@pulserehab.app`) with `Reply-To` set to the sender. A failed email keeps the ticket (the request still returns 500). Logs carry the ticket id only, never the email or message.

**GET /tickets**, **GET /tickets/:ticketId** — Admin only (`isAuthenticated` + `isAdmin`). Cursor-paginated list (`status`, `limit` 1-100, `cursor`), newest first; the detail includes replies. For a future admin app; the first admin is set with one SQL statement (`docs/DEPLOYMENT.md`).

**POST /report** — Auth + CSRF, 5 req/15min/IP, `Idempotency-Key` required (400 without it) — multipart `message` (1-2000), optional `screenshot` (one JPEG, PNG or WebP up to 2 MB, type checked from the bytes, 413 above the limit), `pagePath` (max 200, starts with `/`), `viewport`, `locale`, `diagnostics` (JSON string up to 32 KB, 50 entries, 300 chars per string; scrubbed of emails, tokens and 9+ digit numbers before storing). Creates a `technical` `SupportTicket` plus a `SupportTicketAttachment` (cascade delete) in one transaction, then emails support with the screenshot and `diagnostics.json`. The same key returns the first ticket and sends the email only if the first one failed; the same key with another screenshot is 409. A daily job deletes attachments older than 90 days; the ticket and its diagnostics follow the normal ticket retention. Reader and admin endpoints never return the attachment or diagnostics.

**GET /claude/tickets** — Bearer `SUPPORT_READER_SECRET` (min 16 chars, timing-safe compare, 401 when unset, accepted on the two ticket routes and `GET /chat/claude/guardrail-stats` only), 30 valid reads/15min in total and 10 failed (401) attempts/15min/IP. Returns `{ id, topic, createdAt, status, excerpt (120 chars, emails/phones/long numbers/links redacted), senderEmail (masked) }`, no user id.

**GET /claude/tickets/:ticketId** — same credential and rate limits. Returns `{ id, topic, createdAt, status, message (full text; emails/phones/long numbers redacted, links cut to domain and the first path segment when it reads as a page name), senderEmail (masked) }`, no replies, no user id; 404 for an unknown id.

**GET /chat/claude/guardrail-stats** — same credential and rate limits. Query `days` (1 to 365, default 7). Returns the chat service's anonymous guardrail counts: `{ since, user_text, reply, fallback_reply: { passed, failed }, rules: [{ check_type, rule, count }], passed_reply_suspicion: [{ score, count }] }`. `failed` means a keyword rule matched; the score (0 to 3) marks passed replies worth a look.

`recordTicketReply(ticketId, adminId, body)` (service, no route yet) emails the sender, stores a `SupportTicketReply` and sets the ticket `ANSWERED`; a `CLOSED` ticket is refused.

Retention: a daily in-process job deletes `CLOSED` tickets 6 months after `closedAt` and never-closed tickets 24 months after creation. Purging an account keeps its tickets (`userId` null, email kept) until then; deleting the ticket removes the email and replies.

### AI Model Endpoint — /api/{version}/ai

**GET /model** — Public for now (to be locked to the admin dashboard), 30 req/min/IP → 200 `{ checkIn: { chain: [{ provider, model }] }, chat: { status: "ok" | "disabled" | "unavailable", primary?, fallback? } }`. `checkIn.chain` comes from `buildProviderChain` plus the model id of each provider; `chat` is read from the chat service `GET /chat/model` (internal key, 3 s timeout). Names only.

### Launch Funnel Endpoints — /api/{version}/launch-funnel

Attribution for the Launch Mailer (preflight). Stores only the opaque `lm` token from the email link in `LaunchFunnelToken` (`openedAt`, `guestAt`, `registeredAt`), with no link to `User`.

**POST /open** — Public (no CSRF), 30 req/hour/IP — `{ token }` → 204. Upserts the token and sets the httpOnly `launch_token` cookie (90 days). `POST /auth/guest` (a newly created guest) records `guestAt` and keeps the cookie; `signup`, the guest upgrade and the Google callback record `registeredAt` and clear it; a recording failure never fails the request.

**GET /** — Bearer `LAUNCH_FUNNEL_SECRET` (min 16 chars, timing-safe compare, 401 when unset) → 200 `{ opened: string[], guests: string[], registered: string[] }`, distinct tokens, each of `guests` and `registered` is a subset of opened.

Before storing a code (on `/open`, and again from the cookie at guest creation and signup) the server asks the Launch Mailer whether it issued it (`GET https://launch.bardevs.com/api/funnel-codes/<code>` with `LAUNCH_FUNNEL_SECRET`, 3s timeout). A code it did not issue is dropped silently; `/open` still answers 204. If the Mailer cannot answer or the secret is unset, nothing is stored.

### Changelog Endpoints — /api/{version}/changelog

"What's new" popup. `ChangelogEntry` (`version` PK, unique `sortKey` = major*1,000,000 + minor*1,000 + patch, `itemsHe` and `itemsEn` arrays, `publishedAt`), one row per client version with changes users can see. Written in `src/constants/changelogEntries.ts` (1-6 items, each up to 120 chars in both languages, checked by zod and a unit test) and synced at server boot: upsert by version, rows missing from the file are deleted, an invalid file is logged and skipped. Add an entry after the client `feat` commit bumps `package.json`, with that version. `User.lastSeenChangelogKey` (nullable) is the newest entry the user closed.

**GET /unseen?clientVersion=x.y.z** — Auth (guest or registered) → entries with `sortKey` above the user's last seen key, at or below `clientVersion`, `publishedAt` after the user's `createdAt` (new accounts start clean), newest first, at most 5.

**POST /seen** — Auth (guest or registered) — `{ version }` → 204. Sets `lastSeenChangelogKey` only when it is null or lower.

### Referral Endpoints — /api/{version}/referral

Source attribution for shared links: `?ref=<source>`, `utm_source`, `utm_campaign`, each optional and any mix. Stored in `UserReferral` (`id` PK, nullable unique `userId` with `ON DELETE SET NULL`, nullable `source`, `utmSource`, `utmCampaign`, `createdAt`; indexes on `source` and on `utmSource, utmCampaign`; one row per user, first touch wins; never deleted: the row stays with `userId` null when the user is purged).

**POST /** — Public (no CSRF), 30 req/hour/IP — `{ source?, utmSource?, utmCampaign? }` (each trimmed, lowercased, `[a-z0-9_.-]{1,60}`; at least one) → 204. Sets the httpOnly `referral_source` cookie (90 days, JSON). `POST /auth/guest` (a newly created guest), `signup`, the guest upgrade and a Google callback that creates or converts an account store the referral for that user and clear the cookie (the cookie is validated again on read); an existing-account login never does. A recording failure never fails the request.

**Funnel steps.** `UserReferral` also holds `registeredAt`, `saveDialogAt`, `dashboardAt` (first time wins, null until reached). `registeredAt` is set server-side by signup, the guest upgrade and a Google registration, even when the cookie was already consumed at guest creation. `ReferralVisit` (`id`, `source`, `utmSource`, `utmCampaign`, `createdAt`, no user link, no visitor id) gets one row per `POST /`, so visits that never create a user are counted.

**POST /events** — Auth (guest or registered), 60 req/hour/IP — `{ type: 'saveDialog' | 'dashboard' | 'formShown' | 'sliderMoved' | 'submitted' | 'submitFailed' }` → 204. The last four are anonymous `/start` steps, stored one row per call in `StartFunnelEvent` (`type`, `source`, `createdAt`, no user id) for every visitor; `GET /start-funnel` (Auth, `ADMIN`, optional `from`/`to`) returns their totals. For the other two: Sets that step's time on the caller's `UserReferral` row if still null; a user with no referral is ignored.

**Own testing.** Addresses or CIDR ranges in `FUNNEL_EXCLUDED_IPS` (compared with `CF-Connecting-IP`, never stored) get no visit row, no `UserReferral` row and no funnel step, including the `/start` steps.

**GET /funnel** — Auth, `ADMIN` — optional `from`/`to`. Per `source`: visits (`ReferralVisit`), guests, first check-in, save dialog, signed up, dashboard (a user counts at every step up to the furthest reached), plus `noCheckIn`, D1/D7 return (a check-in on the UTC day 1 or 7 after entry), Google vs email signup, verified email, median hours to signup, and `referrals[]` (shortened id, no email). Sources containing `test` or `check` are filtered out. Read-only, derived from existing tables, no schema change. Logic in `src/lib/referralFunnel.ts` (pure, tested).

**GET /stats?from&to** — Admin (auth, role ADMIN) → 200 `{ message, data: [{ source, utmSource, utmCampaign, total, guests, registered, verified, deleted }] }`, grouped by the three values (null when absent), busiest first. `from`/`to` are ISO dates (default: all time up to now); 400 on a bad date or `from` after `to`. Raw SQL `LEFT JOIN` to `User` (`isGuest`, `emailVerifiedAt`); a row whose user is gone counts in `total` and `deleted`. Counts only.

### Users Endpoints — /api/{version}/users

**PATCH /me** — Update identity fields (auth + CSRF)
```
Request: { firstName?, lastName?, username? }
Response 200: User
Note: bio, location, image, timezone are Profile fields — use PATCH /profile instead
```

**PATCH /password** — Change password (auth + CSRF)
```
Request: { currentPassword, newPassword }
Response 200: User
Note: revokes every older session; this device gets a fresh accessToken cookie
```

**POST /me/delete-code** — Email a code that confirms account deletion (auth + CSRF, 5/15min per user)
```
Response 200: { OTP: null } (the code itself only in development)
```

**DELETE /me** — Delete account (auth + CSRF)
```
Request: { OTP }
Response 200: null, clears auth cookies
Note: the code from /me/delete-code is required, for password and Google-only users alike,
so a stolen session alone can't delete the account. 5 wrong codes void it.
Note: deactivates now and sets deleted_at; a daily job hard-deletes after 30 days
(cascades to profile, check-ins, insights, goals, posts and likes; replies on other users'
posts are kept with a null author, shown as `deleted-user`). Logging back
in (password or Google) within 30 days restores the account. The email and username
stay taken until the purge. Replies and posts of a pending-deletion account are hidden.
Immediate deletion: via support.
```

### Profile Endpoints — /api/{version}/profile

**GET /**
```
Response 200: { message, data: Profile }
```

**PATCH /**
```
Request: { bio?, location?, timezone?, image?, language?, theme?, dailyReminder?, communityAlerts?,
  profileVisibility?, shareNotesWithAI?, aiNotesPromptDismissed?, dateOfBirth?, recoveryType?,
  careProvider?, healthInterests?: string[], activityPreferences?: string[] }
Response 200: { message, data: Profile }
```
Health interests and activity preferences are replaced as whole lists here; there are no add or remove endpoints.

**GET /list/health-interests**
```
Response 200: { message, data: HealthInterest[] }
```

**GET /list/activities**
```
Response 200: { message, data: ActivityPreference[] }
```

### Insight Endpoints — /api/{version}/insight

**GET /observation** — Daily AI observation (auth required, no CSRF)
```
Response 200: { title, type, observation, supportiveDescription, icon } or null
Cached until midnight in user's timezone. Fallback to static template if AI fails.
Detection types (rotate by day): activity_consistency, pain_improvement, energy_improvement,
  better_days_pattern, mood_stability, streak_consistency; checkin_consistency as last resort
```

### Recovery Goal Endpoints — /api/{version}/recovery-goals

**POST /** — Create goal (auth + CSRF) — `{ title, category, description?, targetDate?, isPrimary? }` → 201 Goal

**GET /** — List all goals, optionally filtered by status → 200 Goal[]

**GET /stats** — Aggregate stats: completion rates, streaks, category breakdown → 200

**GET /:goalId** — Single goal with all milestones → 200 `{ goal, milestones[] }`

**PATCH /:goalId** — Update goal fields or status (auth + CSRF) → 200 Goal

**DELETE /:goalId** — Delete goal + all milestones (auth + CSRF, cascading) → 200

**POST /:goalId/milestones** — Create milestones in bulk (auth + CSRF), 1-8 per goal → 201 Milestone[]

**PATCH /:goalId/milestones/:milestoneId** — Update milestone title/description/order → 200

**DELETE /:goalId/milestones/:milestoneId** — Delete milestone (goal must be active) → 200

**PATCH /:goalId/milestones/:milestoneId/complete** — Mark milestone complete; auto-advances next → 200

**PATCH /:goalId/complete** — Manually complete goal (all milestones must be complete) → 200

### Forum Endpoints — /api/{version}/forum

**GET /posts** — Auth — `?limit&page&cursor&filter&search&tag&category` → 200 `{ items, pagination: { total, page, limit, hasMore, nextCursor } }` (`cursor` = id of the last item, replaces `page`)

**POST /posts** — Auth + CSRF — `{ title, body, category, tags }` → 200 Post. A tag that matches no existing slug or name is created with `Tag.needsTranslation = true` (same on PUT). Translating those is a later task

**GET /posts/categories** — Auth — Distinct categories with post counts → 200

**GET /posts/saved** — Auth — Current user's saved posts → 200 Post[]

**GET /posts/:postId** — Auth → 200 Post with replies

**PUT /posts/:postId** — Auth + CSRF, owner only — `{ title?, body?, category?, tags? }` → 200

**DELETE /posts/:postId** — Auth + CSRF, owner only → 200

**POST /posts/:postId/view** — Auth + CSRF — Record a view: one per profile per post per rolling 24h, author excluded → 200 `null`

**POST /posts/:postId/like** — Auth + CSRF — Toggle like/unlike → 200 `{ liked, likes }`

**POST /posts/:postId/save** — Auth + CSRF — Toggle save/unsave → 200 `{ saved }`

**GET /posts/:postId/replies** — Auth — `?limit&page&cursor` → 200 `{ items, pagination }` (same cursor rules as `GET /posts`)

**POST /posts/:postId/replies** — Auth + CSRF — `{ body }` → 200 Reply

**PUT /posts/:postId/replies/:replyId** — Auth + CSRF, owner only → 200

**DELETE /posts/:postId/replies/:replyId** — Auth + CSRF, owner only → 200

**POST /posts/:postId/replies/:replyId/like** — Auth + CSRF — Toggle like → 200 `{ liked, likes }`

**GET /tags** — Auth — `?limit&page&filter&search` → 200 Tag[]

**GET /tags/:tagId** — Auth → 200 Tag

**POST /tags/unknown** — Auth + CSRF — Report unknown tag name (upserts attempt count) → 200

**GET /tags/unknown** — Auth + Admin — All unknown tag attempts sorted by count → 200

**GET /recommendations** — Auth — Pre-computed post recommendations based on latest check-in → 200 `{ status, isStale, posts[], generatedAt, basedOnCheckInId }`. Candidates come from keyword matching and, with `RAG_ENABLED`, from posts close in meaning (pgvector, Bedrock `cohere.embed-multilingual-v3`; the query is activities plus notes only when `shareNotesWithAI`; a post passes the gate at cosine 0.30 or on a condition match; Bedrock failure runs the keyword path). For a mood below 4, with `RISK_FLAG_ENABLED`, only posts a model cleared for their current text are shown (`PostRiskAssessment`), saved snapshots included; flagged, unclassified and edited-since posts are dropped. Both flags default off.

---

## AI Insight Pipeline (High Level)

### Two Pipelines

**Per-Check-In Pipeline**
```
1. User submits check-in → POST /api/{version}/check-in
2. After upsert committed, fetch last N check-ins for user
3. Return the check-in; a background job does the rest
4. decideInsightType() evaluates mood trend, streak, check-in count
5. Generate AI-phrased content, store in the insight table (plus a support message on a bad day)
6. The client polls until insightsStatus says the job is done
```

**Daily Observation Pipeline**
```
1. GET /api/{version}/insight/observation (on-demand, first call each day)
2. Fetch last 30 days of check-ins
3. Run all detection rules (7 types) and pick one of those that apply, rotating by day
4. If pattern detected: generate AI observation
5. Cache result until midnight in user's timezone
6. Return typed observation or null if no pattern detected
```

### Progress Insights (separate, comparison-based)
```
GET /api/{version}/check-in/progress-insights
Compare last 7 days vs previous 7 days across mood, pain, activity
Generate AI narrative; cached 10 minutes per time window
Fallback to deterministic template if AI fails
```

### Constraints
- The model is chosen by the production model audit (`docs/AI-MODEL-AUDIT.md`), not fixed in this document. Current: OpenAI `gpt-6.2-sol` for both check-in AI and chat (chat at low reasoning effort); fallback Google `gemini-3.1-flash-lite` for check-in AI and `gemini-4-hydrogen` for chat. Last audits: check-in 09/12/2026 (run `sol62`; full audit 10/10/2026), chat 24/12/2026 (`pulse--chat/docs/CHAT-MODEL-AUDIT.md`)
- A new audit runs from time to time to decide whether to keep the current model or move to another
- Insights are labeled "AI-assisted" and supportive, not medical diagnosis
- No individual identifiable data sent externally — aggregated patterns only
- All pipelines have static fallback templates when the AI is unavailable
- Insights are explicitly not a substitute for clinical guidance

---

## Metrics for Success

**Engagement**
- Daily Active Users (DAU)
- Check-in completion rate (% of registered users with check-in today)
- Consecutive check-in streak distribution

**Retention**
- 7-day retention rate
- 30-day retention rate
- Churn rate (users inactive >14 days)

**Community**
- Forum posts per week
- Forum engagement (replies, votes)
- Unique forum users per week

**Platform Health**
- API response time (p95 < 200ms)
- Error rate (target < 0.5%)
- TypeScript type safety (100% strict)

---

## Non-Goals (Current Phase)

- Medical diagnosis or clinical decision support
- Integration with electronic health records (EHR)
- Mobile native apps (responsive web for now)
- Medication tracking
- Integration with wearables or health devices
- Third-party data imports

**Explicitly deferred AI behaviors** (require data maturity + medical/legal review before building):
- Predictive suggestions
- Adaptive wellness coaching
- Proactive guidance beyond the rule-based bad-day message
- Emotional diagnosis
- Personalized recovery plans

Post recommendations and the AI chat were on this list and are built.

**Deferred (not current phase):**
- Real-time direct messaging (Socket.io — Phase 2)

**Approved for the future, not built:**
- Therapist view of a patient: a concept design only, after partnerships with physiotherapists exist
- AI-proposed steps for a goal, which the user edits and approves: design approved, waits for physiotherapist partners; its guardrails (what counts as professional advice) are set with them
- Chat memory with the user's consent: planned, plan not yet approved

---

## Future Roadmap

### Shipped (post-POC)
- Google OAuth sign-in — server fully implemented; client has redirect flow (wired up)
- Recovery goals + milestone tracking — full CRUD on server + client
- Daily AI observation endpoint — server implemented; client integrated (behind `insights` feature flag)
- Progress insights — 7-day comparison endpoint on server
- Forum: likes, saves, categories, search, unknown tag reporting, recommendations
- Email change flow (OTP-based)
- Profile settings: bio, location, timezone, health interests, activity preferences, date of birth, recovery type, care provider
- AI chat with history, rename and delete
- Post recommendations after a check-in
- Daily observation card on the dashboard
- Anonymous posts and replies, post sharing
- Progress page with energy chart, "what's new", accessibility menu, bug report, launch funnel
- Hebrew (right to left) and English
- Installable PWA (client-only) — manifest, icons, minimal service worker and a mobile install dialog; no server changes

### In Progress / Feature-Flagged
- **AI Insights page** (`insights: false` on client) — hides only the separate Insights page; the dashboard observation card is live
- **Notifications** (`notifications: false` on client) — UI shell exists (header bell, settings page with push/AI insights/milestone toggles); no backend implementation yet; scaling-deferred

### Phase 2: Enhanced Community (Planned)
- Direct messaging between users (Socket.io)
- Care circles (group recovery support with permission-based access)
- Moderation and safety controls

### Phase 3: Notifications & Reminders (next)
Nothing is sent yet: there is no sender and the `notifications` flag is off. Consent and unsubscribe already exist.
- Next: check-in reminder by email
- Later: push notifications
- Weekly progress summaries via email
- Alerts on mood/pain threshold changes

### Phase 4: Scaling Features (Client-Deferred)
- **Profile level system**: gamification/progress level badge on profile card (server changes needed)
- **Profile image upload**: camera button present on client, hidden behind flag; needs upload API
- **Mentors**: sidebar mentor card is mocked; needs mentor matching API
- **Share Progress**: share check-in/goal progress externally
- **Open feedback, not commitments**: personal metrics (sitting or standing time, range of motion) and a 10-second check-in for a hard day
- **Backfill check-ins**: allow users to log up to 3 past check-ins on onboarding
- **Post translation**: translate forum posts/comments to user's language
- **Reply-to-reply notifications**: notify user when their reply gets a reply
- **Anonymized data sharing**: privacy toggle for contributing anonymized data
- **AI tag normalization**: map typos/variations to canonical tags using `POST /forum/tags/unknown` data
- **AI trend labels**: replace hardcoded trend labels with AI-generated descriptions

### Phase 5: Care Partner Portal (Future)
- Family members can view progress (with consent)
- Secure messaging with patient
- Guidance and support resources

### Phase 6: Async Job Pipeline (Future Infrastructure)
- Background insight generation: built on RabbitMQ behind `JOB_BACKEND` (see the Async Jobs entry above), not Bull
- Redis caching: built (see Caching above)
- Scheduled daily insight batches by timezone

---

## Risks & Assumptions

### Risks
1. **User Adoption**: Recovery is individualized; check-in frequency may vary widely
   - Mitigation: Gentle reminders, community encouragement, emphasize consistency in onboarding

2. **Data Privacy**: Health data requires strict security and compliance
   - Mitigation: Encryption at rest/transit, clear privacy policy, HIPAA-readiness roadmap
   - Consent record (spam law amendment 40, privacy amendment 13): `User.termsAcceptedAt`, `termsVersion`, `privacyVersion` are set at email signup, guest upgrade and Google sign-up; accounts without them get `needsTermsAcceptance` in every user response and an error on any action, with a link to the popup that posts to `POST /auth/accept-terms`. The server enforces it: reading stays open, authenticated writes refuse them with `403` `AUTH_TERMS_REQUIRED`, except accepting, deleting the account and the background writes of a user who is only looking around. Guests are not asked. Reminder emails need their own opt-in (`reminderEmailsConsentAt`) and an unsubscribe token (`reminderUnsubToken`, public `POST /auth/reminders/unsubscribe`); no reminder goes to a user without consent or after unsubscribing
   - Client-side: the privacy policy and terms are static client pages with pre-generated downloadable PDFs (`public/legal/` in the client repo); no server endpoint is involved; the same holds for the accessibility statement (`/accessibility`) and the on-device accessibility menu (client-only, one localStorage key)

3. **AI Accuracy**: Insights must be meaningful and non-harmful
   - Mitigation: Extensive testing, explicit "supportive not medical" framing, human review

4. **Regulatory Compliance**: Healthcare regulations vary by jurisdiction
   - Mitigation: Legal review, clear terms of service, no medical claims

5. **Churn During Recovery**: Patients may complete recovery and leave
   - Mitigation: Design for natural lifecycle; focus on retention during active recovery phase

### Assumptions
1. Users will check in consistently (consistency supports trend accuracy)
2. AI insights will be perceived as helpful and supportive
3. Community interaction reduces isolation (peer support value)
4. Daily trends are sufficient for pattern detection
5. Timezone handling is critical (users may travel during recovery)
6. Server-side upsert for same-day check-in is the right UX default; client sends POST unconditionally

---

## Technical Decisions

1. **One Check-In Per Day**: Enforces consistency, prevents data noise, simplifies trend analysis
2. **Server-Side Upsert for Check-In**: POST /check-in creates or silently updates same-day entry; client needs no 409 handling logic
3. **User/Profile Split**: Identity fields (name, email, role) in User; personalization fields (bio, image, timezone) in Profile — clean auth/presentation separation
4. **Aggregated AI Data**: Privacy-first; no individual identifiers sent externally
5. **Google OAuth via State Cookie**: State parameter generated server-side, stored in httpOnly cookie — prevents CSRF on OAuth callback without client involvement
6. **Asia/Jerusalem Timezone Default**: Avoids UTC-midnight edge cases for UTC+ users (the primary audience); still overridable per user
7. **TanStack Query for Server State**: Caching, invalidation, and real-time updates without boilerplate
8. **Zod + react-hook-form**: Type-safe form validation with clear error messages
9. **PostgreSQL + Prisma**: Type-safe database access, strong schema guarantees
10. **Axios Centralized Instance**: CSRF protection auto-injected, interceptor-based auth refresh

---

## Deployment & Operations

### Current Deployment (production)
- **Frontend**: AWS EC2 + Docker, separate instance from the server — sole public front door at `pulserehab.app`, proxies `/api/:path*` to the server over the private VPC
- **Backend**: AWS EC2 + Docker (`eu-central-1`), one `t3.small` instance (`pulse-server`) — blue/green container swap via SSM, no downtime
- **Database**: AWS RDS PostgreSQL (`pulse-db`, encrypted, deletion-protected, not publicly accessible)
- **Registry**: AWS ECR (`pulse-server-app`), image scanning on push
- Automatic builds + deploy on every CI-green push to `main` (see `docs/DEPLOYMENT.md`)

### Preview / Staging
- **Frontend preview**: Vercel — both a persistent preview at `pulse-rehab.vercel.app` and a `development`-branch staging build
- **Backend staging**: Render (`Pulse--server-staging`), auto-deploys on push to `development` — isolated from AWS production
- Render is preview/staging only now, not production — production moved fully to AWS

### Development Workflow
- Branch per feature/fix → local merge into `development` → PR from `development` into `main` (never feature branch straight to `main`)
- Pull requests for code review
- Automated tests run on PR (typecheck, lint, unit, integration)
- Merge to `main` (through the CI-gated `development` → `main` hop) triggers automated production deploy via GitHub Actions OIDC + SSM — see `docs/DEPLOYMENT.md`

---

## Documentation & Resources

- Backend: [README.md](../README.md)
- API Reference: [docs/API.md](./API.md)
- Code Standards: [CLAUDE.md](../CLAUDE.md) · [CORE_RULES.md](../CORE_RULES.md)
- Folder Structure: [docs/STRUCTURE.md](./STRUCTURE.md)
- Notion (this doc): [Technical PRD — Pulse](https://www.notion.so/Pulse-technical-PRD-3599e15469d280aa940cd64b53b46d38)
