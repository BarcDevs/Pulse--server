# Pulse Backend

Recovery tracking API with AI-powered behavioral insights and community features.

The frontend is installable as a PWA (manifest, icons, install dialog). That is client-only and needs no API changes; see the frontend repo's README.

[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-4-000000?style=flat-square&logo=express&logoColor=white)](https://expressjs.com/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?style=flat-square&logo=prisma&logoColor=white)](https://www.prisma.io/)

[🌐 Live API](https://pulserehab.app/api/status) · [📱 Frontend Repo](https://github.com/BarcDevs/Pulse--client) · [📋 Technical PRD](docs/TECHNICAL_PRD.md)

---

## Table of Contents

- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Architecture](#architecture)
- [Database Schema](#database-schema)
- [Setup](#setup)
- [API Endpoints](#api-endpoints)
- [AI Features](#ai-features)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security](#security)
- [Monitoring](#monitoring)
- [Development Guidelines](#development-guidelines)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 18+ |
| Framework | Express + TypeScript |
| Database | PostgreSQL (RDS in production, Docker locally, Neon for staging) |
| ORM | Prisma |
| Authentication | JWT + bcrypt |
| AI | Google Gemini API |
| Cache and rate limits | Redis (optional: `REDIS_HOST`; off means in-process counters and no cache) |
| Job queue | Postgres polling worker (default) or RabbitMQ (`JOB_BACKEND=rabbitmq`, optional) |
| Monitoring | Sentry |
| Deployment | AWS EC2 + RDS (production), Render (staging) |

---

## Project Structure

```
backend/
├── src/
│   ├── config/
│   │   ├── database.ts          # Prisma client initialization and connection setup
│   │   └── env.ts               # Environment variable loading and validation
│   │
│   ├── middleware/
│   │   ├── auth.ts              # JWT verification; attaches user to request
│   │   ├── errorHandler.ts      # Global error handler; formats and returns error responses
│   │   └── validation.ts        # Zod schema validation for request bodies
│   │
│   ├── routes/
│   │   ├── auth.ts              # /api/auth — register, login
│   │   ├── checkins.ts          # /api/checkins — create, list, stats
│   │   ├── posts.ts             # /api/posts — post CRUD, replies, notifications
│   │   └── users.ts             # /api/users — profile, settings
│   │
│   ├── controllers/
│   │   ├── authController.ts    # Handles register/login, issues JWT
│   │   ├── checkinController.ts # Handles check-in submission and stats aggregation
│   │   ├── postController.ts    # Handles post/reply creation and retrieval
│   │   └── userController.ts    # Handles profile reads and updates
│   │
│   ├── services/
│   │   ├── aiService.ts         # Gemini API integration; generates feedback from check-in history
│   │   ├── authService.ts       # Password hashing, JWT signing, credential verification
│   │   └── notificationService.ts # Creates and dispatches in-app notifications
│   │
│   ├── types/
│   │   ├── express.d.ts         # Extends Express Request with userId and other custom fields
│   │   └── ErrorFactory.ts             # Shared domain types (User, Checkin, Post, etc.)
│   │
│   └── server.ts                # App entry point; registers middleware, routes, and starts server
│
├── prisma/
│   ├── schema.prisma            # Database schema — models, relations, enums
│   └── migrations/              # Auto-generated migration history
│
├── package.json                 # Dependencies and npm scripts
├── tsconfig.json                # TypeScript compiler configuration
└── README.md
```

---

## Architecture

```mermaid
graph TD
  %% ── ACTORS ─────────────────────────────────────────────────────────────
  PATIENT(["👤 Patient"])
  THERAPIST(["🩺 Therapist / Admin"])

  %% ── FRONTEND ────────────────────────────────────────────────────────────
  subgraph FE["🖥️Frontend — React · TypeScript · Next.js"]
      FE_CI["Daily Check-in Form"]
      FE_FORUM["Forum — Posts & Replies"]
      FE_PROFILE["Profile Settings"]
      FE_INSIGHT["AI Insight Panel"]
  end

  %% ── AUTH ────────────────────────────────────────────────────────────────
  subgraph AUTH["🔐 Auth — JWT · RBAC"]
      JWT["JWT Middleware"]
      RBAC["Role Guard<br/>Patient · Therapist · Admin"]
  end

  %% ── BACKEND ─────────────────────────────────────────────────────────────
  subgraph BE["⚙️ Backend — Node.js · Express"]
      API_CI["POST /check-in"]
      API_FORUM["GET · POST /forum"]
      API_PROFILE["PUT /profile"]
      VALIDATE["Input Validation"]
      JOB_QUEUE["Background Job Queue"]
  end

  %% ── REAL-TIME ───────────────────────────────────────────────────────────
  subgraph RT["⚡ Real-time — Socket.io · Redis"]
      SOCKET["Socket.io Server"]
      REDIS["Redis Pub/Sub"]
  end

  %% ── DATABASE ────────────────────────────────────────────────────────────
  subgraph DB["🗄️Database — PostgreSQL · Prisma"]
      DB_USERS[("users")]
      DB_CI[("check_ins")]
      DB_FORUM[("posts / replies")]
      DB_STREAK[("streaks")]
  end

  %% ── AI FEEDBACK LAYER ───────────────────────────────────────────────────
  subgraph AI["🤖 AI Feedback Layer — OpenAI API"]
      AI_LOGIC["Feedback Algorithm"]
      STREAK_CHECK{"streak < threshold?"}
      MOOD_CHECK{"mood falling<br/>3 days in a row?"}
      MSG_MOT["💬 Motivational Message"]
      MSG_ALERT["🚨 Alert — Flag for Therapist"]
      MSG_SUM["📊 Weekly Activity Summary"]
      OPENAI["OpenAI API Call"]
      AI_OUT["Feedback Result"]
  end

  %% ── FLOWS ───────────────────────────────────────────────────────────────

  %% Entry points
  PATIENT --> FE_CI & FE_FORUM & FE_PROFILE
  THERAPIST --> FE_FORUM

  %% Auth gate
  FE_CI & FE_FORUM & FE_PROFILE --> JWT --> RBAC
  JWT -.->|"verify token"| DB_USERS

  %% Flow 1: Daily Check-in
  RBAC -->|"check-in request"| API_CI --> VALIDATE
  VALIDATE -->|"❌ invalid"| FE_CI
  VALIDATE -->|"✅ valid"| DB_CI
  DB_CI --> DB_STREAK --> JOB_QUEUE

  %% AI pipeline
  JOB_QUEUE -->|"trigger AI job"| AI_LOGIC --> STREAK_CHECK
  STREAK_CHECK -->|"Yes"| MSG_MOT
  STREAK_CHECK -->|"No"| MOOD_CHECK
  MOOD_CHECK -->|"Yes"| MSG_ALERT
  MOOD_CHECK -->|"No"| MSG_SUM
  MSG_MOT & MSG_ALERT & MSG_SUM --> OPENAI --> AI_OUT
  AI_OUT -->|"display insight"| FE_INSIGHT
  MSG_ALERT -->|"push alert"| SOCKET

  %% Flow 2: Forum Engagement
  RBAC -->|"forum request"| API_FORUM --> DB_FORUM
  DB_FORUM -->|"new reply event"| SOCKET --> REDIS -->|"broadcast"| FE_FORUM
  REDIS -->|"alert notification"| THERAPIST

  %% Flow 3: Profile Management
  RBAC -->|"profile update"| API_PROFILE --> DB_USERS
```

### Key Flows

**Daily Check-in** — Patient submits a check-in → validated → saved to `check_ins` + `streaks` → the response returns at once and a database-backed job (`CheckInAiJob`, claimed with `FOR UPDATE SKIP LOCKED`, two attempts 10 s apart, restart-safe) runs the AI pipeline → Gemini generates a motivational message, trend alert, or weekly summary → the client polls `GET /check-in?limit=1` until `insightsStatus` is `ready` and shows the result in the AI Insight Panel.

**Forum Engagement** — Authenticated request passes the JWT + RBAC guard → post/reply written to `posts/replies` → a `new reply` event fires through Socket.io → Redis broadcasts the update to all subscribed clients in real time.

**Profile Management** — Profile update passes auth → written directly to `users` table.

---

## Database Schema

### Users
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| email | String | Unique |
| username | String | Unique |
| password | String | Hashed |
| firstName | String | Core identity |
| lastName | String | Core identity |
| role | Enum | USER · ADMIN |
| lastCheckInAt | DateTime | Optional |
| createdAt | DateTime | |
| active | Boolean | Account status |
| isGuest | Boolean | `true` for an anonymous guest session (placeholder name/email/username); `false` after `POST /auth/guest/upgrade` or for any normal signup. Guests older than the guest token lifetime plus one day (8 days in production) are deleted |
| termsAcceptedAt, termsVersion, privacyVersion | DateTime, String, String | When and on which dated versions of the terms and the privacy policy the user accepted. Null for accounts made before this was recorded; those users must accept again (`needsTermsAcceptance` in user responses) and get `403` `AUTH_TERMS_REQUIRED` on writes until they do (reading stays open). Never returned in an API response |
| reminderEmailsConsentAt, reminderEmailsUnsubAt, reminderUnsubToken | DateTime, DateTime, String (unique) | Separate opt-in for reminder emails and the unsubscribe link secret. No reminder is sent without consent or after an unsubscribe |
| deleted_at | DateTime | Set on account deletion (confirmed with a code emailed to the account); hard-deleted 30 days later unless the user logs back in |

An account past the grace period is deleted first; its id is kept in `PendingChatErasure` until the chat service has erased its history.

### Profile
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| userId | UUID | FK → Users, 1-to-1 unique |
| image | String | Optional, avatar URL |
| bio | String | Optional, max 500 chars |
| location | String | Optional, broad/regional only |
| timezone | String | IANA timezone, defaults to `Asia/Jerusalem` |
| shareNotesWithAI | Boolean | Default `false`. Check-in notes reach AI (insights, chat) only when `true` |
| aiNotesPromptDismissed | Boolean | Default `false`. `true` after "no, don't remind me again"; the client asks while both flags are `false` |
| healthInterests | Relation | Many-to-many via ProfileHealthInterest |
| activityPreferences | Relation | Many-to-many via ProfileActivityPreference |
| createdAt | DateTime | Auto-created with User |
| updatedAt | DateTime | Updated on profile changes |

### HealthInterest (Master Table)
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| slug | String | Unique, URL-safe identifier |
| name | String | Display name |
| description | String | Optional |
| category | String | Optional, for UI grouping |
| sortOrder | Int | Optional, for ranking |
| isActive | Boolean | Soft-delete flag |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### ActivityPreference (Master Table)
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| slug | String | Unique, URL-safe identifier |
| name | String | Display name |
| description | String | Optional |
| category | String | Optional, for UI grouping |
| sortOrder | Int | Optional, for ranking |
| isActive | Boolean | Soft-delete flag |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### ProfileHealthInterest (Junction)
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| profileId | UUID | FK → Profile |
| healthInterestId | UUID | FK → HealthInterest |
| addedAt | DateTime | Timestamp |

### ProfileActivityPreference (Junction)
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| profileId | UUID | FK → Profile |
| activityPreferenceId | UUID | FK → ActivityPreference |
| addedAt | DateTime | Timestamp |

### DailyCheckIn
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| userId | UUID | FK → Users |
| checkInDate | Date | User's local calendar date (UTC midnight) |
| moodScore | Int | 1–10 |
| painLevel | Int | 1–10 |
| energyLevel | Int? | 1–10, optional; `null` on older check-ins. Used by AI insights, progress, daily observation, recommendation trend and chat summary when reported; no intervention rule uses it |
| activities | String[] | |
| notes | String | Optional |
| createdAt | DateTime | |
| updatedAt | DateTime | Set on PATCH, null on first create |

### Posts
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| userId | UUID | FK → Users |
| title | String | |
| content | String | |
| category | Enum | `recovery` · `support` · `tips` |
| createdAt | DateTime | |
| updatedAt | DateTime | |

### Replies
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| postId | UUID | FK → Posts |
| userId | UUID | FK → Users |
| content | String | |
| createdAt | DateTime | |

### Notifications
| Field | Type | Notes |
|---|---|---|
| id | UUID | Primary key |
| userId | UUID | FK → Users |
| type | Enum | `reply` · `mention` |
| message | String | |
| link | String | |
| read | Boolean | |
| createdAt | DateTime | |

---

## Setup

### Prerequisites

- Node.js 18+
- Docker (the local database runs from `docker-compose.dev.yml`)
- Google Gemini API key

### Installation

1. **Clone and install dependencies**
   ```bash
   git clone https://github.com/BarcDevs/Pulse--server.git
   cd Pulse--server
   npm install
   ```

2. **Create `.env` file**
   ```env
   NODE_ENV=development
   PORT=3000
   DEV_DATABASE_URL=postgresql://postgres:password@localhost:5432/pulse_dev
   JWT_SECRET=your-secret-key
   GEMINI_API_KEY=your-gemini-api-key
   SENTRY_DSN=your-sentry-dsn
   ```
   Do not set `DATABASE_URL` locally: it is the production (RDS) URL and overrides `DEV_DATABASE_URL` when set.

3. **Set up the database**
   ```bash
   docker compose -f docker-compose.dev.yml up -d
   npx prisma generate
   npx prisma migrate deploy
   ```
   `npm run typecheck`, `npm test` and `npm run test:integration` run `prisma generate` first (with a dummy `DEV_DATABASE_URL` when none is set), so a fresh clone needs no manual generate to check or test.

4. **Start the development server**
   ```bash
   npm run dev
   ```

---

Create requests (post, reply, goal, milestone, support message) accept an optional `Idempotency-Key` header, so a repeat creates nothing. Keys last 24 hours, see `docs/API.md`.

## API Endpoints

All endpoints are prefixed with `/api/{version}` (`{version}` comes from the required `SERVER_API_VERSION` env var; there is no default, and the server will not start without it. Production uses `v2`). Full interactive documentation is available at `/api-docs` in development.

### Error Responses

The server is language-agnostic — error `message` is always English (for logs/Swagger/dev
display only). Every error response also carries a stable `code` for the client to drive its own
translation table, plus optional `params` for interpolating dynamic values (e.g. a resource name).

```jsonc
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

Codes are fixed per error-factory method, not per resource — `NOT_FOUND` covers every resource
type via `params.resource`, so the client's translation table doesn't grow as new resources are
added server-side. Full list (`src/constants/errorCodes.ts`):

| Code | Meaning |
|---|---|
| `AUTH_GENERIC` | Generic auth failure |
| `AUTH_CREDENTIALS` | Invalid login credentials |
| `AUTH_UNAUTHORIZED` | Not authenticated |
| `AUTH_FORBIDDEN` | Authenticated but not permitted |
| `AUTH_TERMS_REQUIRED` | Signed in, but the terms and privacy policy are not accepted yet (`403`) |
| `AUTH_RESET_PASSWORD` | Password reset failed |
| `AUTH_CONFLICT` | Auth-related conflict (e.g. email/username already in use) |
| `AUTH_OAUTH` | Google OAuth failure |
| `NOT_FOUND` | Resource not found (`params.resource` names it) |
| `CONFLICT` | Generic resource conflict |
| `VALIDATION_GENERIC` | Generic input validation failure |
| `VALIDATION_OTP` | Invalid OTP |
| `VALIDATION_ZOD` | Schema validation failure (`params.property` names the field) |
| `INTERNAL_ERROR` | Unhandled server error |

### Authentication

**Postman Collection:** [`postman/Pulse-Auth.collection.json`](postman/Pulse-Auth.collection.json)

| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/{version}/auth/login` | — | — | Login and receive JWT cookie |
| `POST` | `/api/{version}/auth/signup` | — | 5/hour | Register new user |
| `POST` | `/api/{version}/auth/accept-terms` | Cookie + CSRF | — | Record terms and privacy acceptance (and the optional reminder opt-in) for an account with `needsTermsAcceptance` |
| `POST` | `/api/{version}/auth/reminders/unsubscribe` | — (no CSRF) | — | Unsubscribe from reminder emails with the token from the email link |
| `POST` | `/api/{version}/auth/guest` | — (no CSRF) | 10/hour | Start or reuse an anonymous guest session (check-in and result only); needs an `X-Requested-With` header (logged when missing, `403` once `REQUIRE_GUEST_HEADER=true`, default off); returns `{ user, _csrf }` |
| `POST` | `/api/{version}/auth/guest/upgrade` | Guest cookie + CSRF | 5/hour | Convert the guest to a real account on the same row (`{ email, password }`, names optional); re-issues cookies, sends no email |
| `GET` | `/api/{version}/auth/google/callback` | Guest cookie (optional) | — | With a guest cookie and a new Google identity, the guest row becomes the Google account (check-ins kept); an existing Google or verified-email account wins |
| `GET` | `/api/{version}/auth/csrf` | — | — | Get CSRF token |
| `POST` | `/api/{version}/auth/logout` | CSRF | — | Logout and clear session |
| `GET` | `/api/{version}/auth/me` | Cookie | — | Get current user profile |
| `POST` | `/api/{version}/auth/forgot-password` | — | 5/15min | Send password reset OTP to email |
| `POST` | `/api/{version}/auth/confirm-email` | — | 5/15min | Confirm email address with OTP |
| `POST` | `/api/{version}/auth/verify-reset-code` | — | 5/15min | Check a reset OTP without consuming it |
| `PUT` | `/api/{version}/auth/reset-password` | — | 5/15min | Reset password with OTP |

Guests are rejected with `403` on every protected route except check-in, check-in stats/progress insights, `insight/observation`, `auth/me`, `auth/refresh`, `auth/logout` and `auth/guest/upgrade`, and are capped at 3 check-ins (one per day). Guests get AI insights for the first submission only and never the AI weekly summary (`progress-insights`).

**Password Requirements** (signup, guest upgrade, reset and change password):
- Minimum 8 characters
- At least one uppercase letter, one lowercase letter and one digit
- No 4 or more repeated or sequential characters in a row (like `1234`, `abcd`, `aaaa`)
- Special characters allowed (!, @, #, $, etc.)

Login keeps the older rule (8+ characters, a letter and a digit) so existing accounts can still sign in.

### Check-ins *(protected)*

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/{version}/check-in` | Cookie | Get check-in history |
| `POST` | `/api/{version}/check-in` | Cookie + CSRF | Upsert today's check-in (201 new, 200 updated) |
| `PATCH` | `/api/{version}/check-in` | Cookie + CSRF | Update today's check-in (404 if none) |
| `GET` | `/api/{version}/check-in/stats` | Cookie | Get aggregated check-in stats |
| `GET` | `/api/{version}/check-in/progress-insights` | Cookie | Get weekly progress narrative (7-day vs 7-day comparison) |

### Insight *(protected)*

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/{version}/insight/observation` | Cookie | Get today's AI observation about a detected recovery pattern |

### Forum *(protected)*

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/{version}/forum/posts` | Cookie | List posts (supports `?tag=`, `?page=` or `?cursor=`) |
| `POST` | `/api/{version}/forum/posts` | Cookie + CSRF | Create new post |
| `GET` | `/api/{version}/forum/posts/:postId` | Cookie | Get single post |
| `PUT` | `/api/{version}/forum/posts/:postId` | Cookie + CSRF | Update post |
| `DELETE` | `/api/{version}/forum/posts/:postId` | Cookie + CSRF | Delete post |
| `POST` | `/api/{version}/forum/posts/:postId/share` | Cookie | Increment post share count |
| `POST` | `/api/{version}/forum/posts/:postId/view` | Cookie + CSRF | Record a post view (once per profile per 24h, author excluded) |
| `GET` | `/api/{version}/forum/replies` | Cookie | List replies |
| `POST` | `/api/{version}/forum/replies` | Cookie + CSRF | Add reply to a post |
| `PUT` | `/api/{version}/forum/replies/:replyId` | Cookie + CSRF | Update reply |
| `DELETE` | `/api/{version}/forum/replies/:replyId` | Cookie + CSRF | Delete reply |
| `GET` | `/api/{version}/forum/tags` | Cookie | List all tags, including ones users created on posts (`needsTranslation`) |
| `GET` | `/api/{version}/forum/votes` | Cookie + CSRF | Vote on a post or reply |

### Profile *(protected)*

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/{version}/profile` | Cookie | Get user profile with interests/activities |
| `PATCH` | `/api/{version}/profile` | Cookie + CSRF | Update profile (image, bio, location, timezone) |
| `POST` | `/api/{version}/profile/health-interests` | Cookie + CSRF | Add health interests by slug |
| `DELETE` | `/api/{version}/profile/health-interests/:slug` | Cookie + CSRF | Remove health interest |
| `POST` | `/api/{version}/profile/activities` | Cookie + CSRF | Add activity preferences by slug |
| `DELETE` | `/api/{version}/profile/activities/:slug` | Cookie + CSRF | Remove activity preference |
| `GET` | `/api/{version}/profile/list/health-interests` | — | List all available health interests |
| `GET` | `/api/{version}/profile/list/activities` | — | List all available activity preferences |

### Support

**Postman Collection:** [`postman/Pulse-Support.collection.json`](postman/Pulse-Support.collection.json)

| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/{version}/support/contact` | Optional (no CSRF) | 5/15min | Store the message as a support ticket, then email it to support (`SUPPORT_EMAIL`, default `support@pulserehab.app`); signed-in users' account email is used as sender, otherwise `email` is required. Tickets are deleted 6 months after being closed (24 months if never closed) |
| `POST` | `/api/{version}/support/report` | Required + CSRF | 5/15min | Report a problem: multipart `message` (1-2000), optional `screenshot` (one JPEG, PNG or WebP, max 2 MB, type read from the bytes), `pagePath`, `viewport`, `locale` and `diagnostics` (JSON, max 32 KB, scrubbed of emails, tokens and long numbers). Needs an `Idempotency-Key` header (400 without it; a repeat returns the first ticket, the same key with another file is 409). Stored as a `technical` support ticket and emailed to support with the screenshot and `diagnostics.json`. Screenshots are deleted after 90 days |
| `GET` | `/api/{version}/support/tickets` | Cookie, `ADMIN` | - | Stored support tickets, newest first (`?status=`, `?limit=`, `?cursor=`) |
| `GET` | `/api/{version}/support/tickets/:ticketId` | Cookie, `ADMIN` | - | One ticket with its replies |
| `GET` | `/api/{version}/chat/claude/guardrail-stats` | Bearer `SUPPORT_READER_SECRET` | same bucket as the ticket reader | Anonymous counts of the chat guardrail for the Claude reader: passed, failed and the rules that matched in the last `days` (1 to 365, default 7) |
| `GET` | `/api/{version}/support/claude/tickets` | Bearer `SUPPORT_READER_SECRET` | 30 valid reads/15min in total, 10 failed (401) attempts/15min/IP | Ticket summaries for the Claude reader: id, topic, createdAt, status, short redacted excerpt, masked sender email, no user id |
| `GET` | `/api/{version}/support/claude/tickets/:ticketId` | Bearer `SUPPORT_READER_SECRET` | same as the list | One ticket for the Claude reader with the full message redacted (emails, phones, long numbers; links cut to domain and the first path segment when it reads as a page name), masked sender email, no replies, no user id |
| `GET` | `/api/{version}/ai/model` | None (open for now, to be locked to the admin dashboard) | 30/min/IP | The AI models running now: `checkIn.chain` (provider and model, primary first, from the server config) and `chat` (`status` `ok` with `primary` and `fallback` read from the chat service, `disabled` when chat is not configured, `unavailable` when it does not answer in 3 s). Always 200, names only |
| `POST` | `/api/{version}/launch-funnel/open` | None (no CSRF) | 30/hour | Record a Launch Mailer `lm` token as opened and set the `launch_token` cookie; signup (email or Google) then records it as registered; `POST /auth/guest` records it as a guest |
| `GET` | `/api/{version}/launch-funnel` | Bearer `LAUNCH_FUNNEL_SECRET` | - | `{ opened, guests, registered }` distinct tokens for preflight; 401 without the secret |

Before storing a code (on `/open`, and again from the cookie at guest creation and signup) the server asks the Launch Mailer whether it issued it (`GET https://launch.bardevs.com/api/funnel-codes/<code>` with `LAUNCH_FUNNEL_SECRET`, 3s timeout). A code it did not issue is dropped silently; `/open` still answers 204. If the Mailer cannot answer or the secret is unset, nothing is stored.
| `GET` | `/api/{version}/changelog/unseen` | Cookie (guest or user) | - | What's new entries the user has not closed, up to `clientVersion`, newest first, at most 5; items in `he` and `en` |
| `POST` | `/api/{version}/changelog/seen` | Cookie (guest or user) | - | `{ version }`, the newest entry the popup showed; moves the user's last seen entry forward only |
| `POST` | `/api/{version}/referral` | None (no CSRF) | 30/hour | Set the `referral_source` cookie from a shared link's `ref`, `utm_source` and `utm_campaign` (each optional, at least one); the first user created afterwards (guest, signup, Google) is stored with them in `UserReferral`; each call also stores one `ReferralVisit` row (source only, no visitor id) |
| `POST` | `/api/{version}/referral/events` | Cookie (guest or user) | 60/hour | Report a funnel step. `saveDialog`, `dashboard`: first time on the user's `UserReferral` row. `formShown`, `sliderMoved`, `submitted`, `submitFailed`: anonymous `/start` steps (no user id), totals at `GET /referral/start-funnel` (admin). Addresses in `FUNNEL_EXCLUDED_IPS` are never counted |
| `GET` | `/api/{version}/referral/stats` | Cookie, `ADMIN` | - | Users per `source`/`utmSource`/`utmCampaign` with `guests`, `registered`, `verified`, `deleted` counts; optional `from`/`to` |
| `GET` | `/api/{version}/referral/funnel` | Cookie, `ADMIN` | - | Funnel per `source`: link visits, guest sessions, first check-in, save dialog, signed up, dashboard, plus D1/D7 return, signup split, email verified, median hours to signup and one row per referral (shortened id, no email); test sources (`test`/`check` in the name) left out; optional `from`/`to` |

### Chat *(protected, registered users only)*

Front door to the Python chat service (contract: `pulse--chat/docs/chat-contract.md`). The browser never reaches Python: Node authenticates, then calls it with `X-Internal-API-Key`, `X-User-ID`, `X-Request-ID` and `traceparent`. Chat history lives in the chat service's own database; Node does not store it. Off unless `CHAT_SERVICE_URL` is set (routes answer 503).

| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/api/{version}/chat/messages` | Cookie + CSRF | 10/min/user | Body `{ conversationId?, content (max 2000), locale: he\|en }`. Answers 202 `{ conversationId, messageId, status }`; the reply arrives as events on the WebSocket |
| `GET` | `/api/{version}/chat/conversations` | Cookie | - | The user's conversations, newest first (`?cursor=`, `?limit=` max 50) |
| `GET` | `/api/{version}/chat/conversations/:conversationId/messages` | Cookie | - | Messages of one conversation; also the way to recover after a missed WebSocket event |
| `PATCH` | `/api/{version}/chat/conversations/:conversationId` | Cookie + CSRF | - | Rename a conversation (`title`, 1 to 60 characters) |
| `POST` | `/api/{version}/chat/conversations/:conversationId/continue` | Cookie + CSRF | shares the message limit | Body `{ locale: he\|en }`. 201 with a new conversation that opens with a summary (`isSummary`); 502 when no summary could be made |
| `DELETE` | `/api/{version}/chat/conversations/:conversationId` | Cookie + CSRF | - | Hard-delete a conversation and its messages |
| `WS` | `/api/{version}/chat/ws` | Cookie (`accessToken`), allowed `Origin` | max 5 sockets/user | Server to browser only. Events `message.delta`, `message.complete`, `message.failed`, `message.blocked`, JSON as in the contract. Needs `REDIS_HOST` (Python publishes to Redis channel `chat:user:{userId}`) |

Context sent with each message: the profile `location` (raw text; the chat service resolves the country and hotlines) and a plain-data summary of the last 7 days of check-ins (count, average mood and pain, latest check-in, most common activities). Check-in notes are included only when the profile has `shareNotesWithAI` on. If the summary cannot be built the message is still sent without it.

Optional quick-reply chips: an assistant reply may carry `suggestions: string[]` (about 3 short strings, same language as the reply), in `data.suggestions` of the `message.complete` event and as `suggestions` on stored assistant messages from the messages route. Node forwards the WebSocket event untouched and copies `suggestions` through the messages route (key absent when null or empty); the chat service decides whether to produce them (contract: `pulse--chat/docs/chat-contract.md`). Clients must treat the field as absent-safe. `message.complete` can arrive a few seconds later when suggestions are on (second model call).
 Every message item also carries `fallbackUsed: boolean` (`true` when the fallback model wrote the reply because the main one failed); on the WebSocket the same flag arrives as `data.fallback_used` on `message.complete`.

Upstream errors: 404, 422 and 429 pass through; a 401 or 400 from the chat service is our config bug and answers 502; an unreachable service answers 503.

### Recovery Goals *(protected)*

Structured goal tracking with milestones and progress calculation. Complete reference in [`docs/API.md`](docs/API.md).

**Postman Collection:** [`postman/Pulse-RecoveryGoals.collection.json`](postman/Pulse-RecoveryGoals.collection.json)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/api/{version}/recovery-goals` | Cookie | List all goals with progress |
| `GET` | `/api/{version}/recovery-goals?status=ACTIVE` | Cookie | Filter goals by status (ACTIVE/PAUSED/COMPLETED/ABANDONED) |
| `POST` | `/api/{version}/recovery-goals` | Cookie + CSRF | Create goal (category: PHYSICAL/MENTAL/LIFESTYLE) |
| `GET` | `/api/{version}/recovery-goals/:goalId` | Cookie | Get goal with milestones |
| `PATCH` | `/api/{version}/recovery-goals/:goalId` | Cookie + CSRF | Update goal details or transition status (see state machine below) |
| `DELETE` | `/api/{version}/recovery-goals/:goalId` | Cookie + CSRF | Delete goal and milestones |
| `POST` | `/api/{version}/recovery-goals/:goalId/milestones` | Cookie + CSRF | Create milestones (1–8 per goal) |
| `PATCH` | `/api/{version}/recovery-goals/:goalId/milestones/:milestoneId` | Cookie + CSRF | Update milestone (title/description/order) |
| `PATCH` | `/api/{version}/recovery-goals/:goalId/milestones/:milestoneId/complete` | Cookie + CSRF | Mark milestone complete (unlocks next) |
| `DELETE` | `/api/{version}/recovery-goals/:goalId/milestones/:milestoneId` | Cookie + CSRF | Delete milestone |
| `PATCH` | `/api/{version}/recovery-goals/:goalId/complete` | Cookie + CSRF | Mark goal complete (all milestones must be done) |
| `GET` | `/api/{version}/recovery-goals/stats` | Cookie | Goal and milestone completion stats with streak |

**Status state machine:** ACTIVE → PAUSED/ABANDONED/COMPLETED · PAUSED → ACTIVE/ABANDONED · ABANDONED → ACTIVE · COMPLETED is terminal. Timestamps (`pausedAt`, `completedAt`, `abandonedAt`) set automatically.

---

## AI Features

Powered by **Google Gemini API** for personalized recovery insights.

Per-check-in insight prompts include the user's recent check-in notes unless they turn off
"use my notes for insights" in their privacy settings (`shareNotesWithAI` on the profile).

### Text length limits

Every AI text kind has a limit per language, defined once in `TEXT_LIMITS`
(`src/constants/aiInsight/textLimits.ts`). The prompt states the limit from that table and
`validateGeneratedText(kind, language, text)` enforces it, so the two cannot drift. A reply 2 words
or 15 characters over still passes; anything longer is regenerated once, then the static fallback is
used. Prompts also carry a plain-tone rule (everyday words, no statistics wording, one concrete point).

| Kind | Hebrew (words / chars) | English (words / chars) | Sentences |
|---|---|---|---|
| `MOTIVATIONAL` | 30 / 190 | 40 / 250 | 2 |
| `WEEKLY_SUMMARY`, `MOOD_DROP_ALERT`, `BAD_DAY_SUPPORT` | 35 / 220 | 45 / 280 | 2 |
| `PROGRESS_SUMMARY` | 40 / 250 | 52 / 320 | 2 |
| `DAILY_OBSERVATION` (title) | 5 / 33 | 7 / 45 | 1 |
| `DAILY_OBSERVATION_DESCRIPTION` | 15 / 98 | 20 / 128 | 1 |

### Daily Observation (`GET /api/{version}/insight/observation`)

A short AI-phrased observation surfacing one detected pattern from the user's recent check-ins.

| Property | Detail |
|---|---|
| Trigger | On-demand (called by client on load) |
| Cache | Until midnight in the user's timezone |
| Context | Last 30 days of check-ins |
| Fallback | Static template per observation type if AI fails |
| Detection window | Last 5–10 check-ins depending on type |

**Detected patterns (priority order):**

| Pattern | Signal |
|---|---|
| Activity consistency | Moving regularly (≥ 3 of last 5 check-ins) |
| Pain improvement | Lower average pain vs. prior 5 check-ins |
| Better days pattern | ≥ 3 good days (mood ≥ 7, pain ≤ 4) in last 5 |
| Mood stability | Low mood variance (range ≤ 2) in last 5 |
| Streak consistency | Check-in streak ≥ 5 consecutive days |
| Check-in consistency | ≥ 10 lifetime check-ins (engagement fallback) |

Returns `null` when no pattern meets the threshold — no forced insight.

### Progress Insights (`GET /api/{version}/check-in/progress-insights`)

Compares the last 7 days against the previous 7 days and returns a narrative trend summary with delta metrics.

| Property | Detail |
|---|---|
| Trigger | On-demand |
| Cache | 10 minutes per time window |
| Trend labels | `improving` · `declining` · `stable` · `mixed` |
| Fallback | Deterministic summary if AI fails |

### Forum Recommendations (`GET /api/{version}/recommendations`)

Posts shown after a check-in. The server scores keyword candidates (activities, tags, words) and, with `RAG_ENABLED`, also posts close in meaning to the check-in, in Hebrew and English.

| Property | Detail |
|---|---|
| Embeddings | Bedrock `cohere.embed-multilingual-v3` (eu-central-1), 1024 dimensions, stored in pgvector (`PostEmbedding`) |
| Posts | Embedded by a sweep every 5 minutes, 20 posts per round. A text up to 1500 characters is one vector; a longer one is packed paragraph by paragraph into chunks of at most 1500 characters with a 200-character overlap. A post scores by its best chunk |
| Query | Check-in activities, plus the notes only when the user shares notes with AI. Never stored or logged |
| Gate and score | A post passes on a condition match or a cosine of at least 0.30; its semantic score is the cosine rescaled from 0.30 to 1 |
| Fallback | If the query embedding fails (3 s timeout), the keyword path runs as before. Each fallback is logged as a warning with the count of fallbacks and searches since the process started |
| Ranking | A post with no vector yet gets a semantic score of 0, so it can pass only on a condition match and ranks below an embedded post of equal condition match |
| Index | Search is an exact scan. Add an HNSW index when `findNearestPosts` is above 50 ms at p95 over a day of production check-ins, or the chunk table passes 100000 rows |
| Sweeps | Run inside the server process. Two instances (a blue/green swap) may sweep the same post once each; writes are upserts, so the cost is a duplicate model call, never a wrong result |
| Flag | `RAG_ENABLED`, default off |

**Risk flag.** For a mood below 4 a post is recommended only when a model (`gemini-3.1-flash-lite`) cleared its current text as not showing a crisis. A sweep every 5 minutes classifies posts (batch 20, 10 s timeout, 5 tries per text, then an error log; a post that used its tries is tried again after 24 hours, and every pass logs an error with the number of posts still unclassified) and stores the verdict in `PostRiskAssessment`. Flagged, unclassified and edited-since posts are dropped, popular fallback posts included. A Hebrew and English phrase list stays as a backup. Saved snapshots pass the same mood filter again when served. One model call holds at most 50,000 characters of title and body, since the model missed crisis posts in a batch of 20 long ones. Flag `RISK_FLAG_ENABLED`, default off, independent of `RAG_ENABLED`. Before enabling: check Google's data terms and the privacy page text.

---

## Scripts

```bash
npm run dev      # Start with hot reload
npm run build    # Compile TypeScript
npm start        # Run compiled code
npm run migrate  # Run Prisma migrations
npm run seed     # Seed database with test data
```

---

## Testing

### Integration Tests

Integration tests need Postgres on `localhost:5433` (see `src/__tests__/integration/setup/envSetup.ts`). Start it locally with:

```bash
docker-compose -f docker-compose.test.yml up -d
npm run test:integration
```

CI runs its own Postgres service container automatically — no setup needed there.

### Manual Testing

```bash
# Sign up a new user
curl -X POST http://localhost:3000/api/{version}/auth/signup \
  -H 'Content-Type: application/json' \
  -d '{"email":"test@example.com","firstName":"Test","lastName":"User","password":"Password123"}'

# Create a check-in (replace <token> with JWT from login)
curl -X POST http://localhost:3000/api/{version}/check-in \
  -H 'Content-Type: application/json' \
  -H 'Cookie: accessToken=<token>' \
  -H 'x-csrf-token: <csrfToken>' \
  -d '{"moodScore":7,"painLevel":3,"activities":["walking","stretching"],"notes":"Feeling better today"}'
```

---

## Deployment

**Production** runs on **AWS EC2 + RDS** (eu-central-1), via Docker — not Render.
Full infra details, redeploy steps, secrets layout, and build-time gotchas specific to
this stack: see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

The client (separate EC2+Docker instance) is the public front door at
[pulserehab.app](https://pulserehab.app), proxying `/api/:path*` to this server over
the private VPC — this server is no longer hit directly on the root path.
The client also serves the legal pages (`/privacy`, `/terms`) and their downloadable PDFs as
static files; the server has no endpoints for them.

### Required Environment Variables

```
NODE_ENV
PORT
SERVER_API_VERSION
ORIGIN
DATABASE_URL
JWT_SECRET
REQUIRE_GUEST_HEADER (optional, default false: when true, POST /auth/guest needs an X-Requested-With header; accepts only true or false, any other value stops startup)
GOOGLE_AI_API_KEY / OPENAI_API_KEY (ANTHROPIC_API_KEY only if the `anthropic` provider is used; the prod chain is OpenAI then Google, and the deploy script no longer reads an Anthropic secret). `GOOGLE_FREE_AI_API_KEY` is for local development only: production ignores it and the deploy script does not read it.
```

Optional flags, both default off: `RAG_ENABLED` (post embeddings and search by meaning; needs the Bedrock permission for the embedding model) and `RISK_FLAG_ENABLED` (model risk flag for low-mood recommendations). Production sets `RAG_ENABLED=true` and `RISK_FLAG_ENABLED=true` in `scripts/deploy/ec2-redeploy.sh`.

Required: `SERVER_API_VERSION` (no default). Optional chat: `CHAT_SERVICE_URL` (for example `http://chat:8080`), `CHAT_SERVICE_API_VERSION` (the chat service's own API version, same value as its `CHAT_API_VERSION`; both URL and version must be set for chat to be on) and `CHAT_INTERNAL_API_KEY` (same value as the chat service). Chat events also need `REDIS_HOST`.

Optional tracing (OpenTelemetry): set `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and each request is recorded as one trace, with its database queries, queue messages and calls to chat and the AI models. Locally: `docker compose -f docker-compose.dev.yml --profile tracing up -d`, `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT=http://localhost:4318/v1/traces`, `OTEL_TRACES_SAMPLER_ARG=1`, then http://localhost:16687. Details in `docs/DEPLOYMENT.md`.

`DATABASE_URL` needs `?uselibpqcompat=true&sslmode=require` appended — RDS enforces
SSL by default, and omitting it fails with a misleading Prisma "denied access" error.

---

## Staging Environment

Every push to `development` auto-deploys `Pulse--server-staging`, isolated from production.

| Property | Value |
|---|---|
| URL | https://pulse-owgg.onrender.com |
| Branch | `development` |
| Render project/env | Project **Pulse** → Environment **Staging** (prod lives in **Production**) |
| Database | Neon branch `staging` (copy-on-write snapshot of `main` taken at branch creation — does not live-sync, drifts independently) |
| CORS | `ORIGIN` set to the staging client URL only — prod client origin gets no CORS headers |
| Google OAuth | Separate Authorized JS origin + redirect URI (`/api/{version}/auth/google/callback` on the staging URL) |
| `NODE_ENV` | `production` (Render's default for Node web services) — **do not change.** Build uses `tsc`, which doesn't read `NODE_ENV`, but other tooling in the pipeline expects `production`/`development`/`test` only — setting `staging` may break assumptions elsewhere. |
| `APP_ENV` | `staging` — overrides the app's internal `env` config value without touching `NODE_ENV`. Set this on the staging Render service only. |
| Migrations | Run automatically on every start via the `prestart` npm script (`scripts/prestart.cjs`) when `APP_ENV=staging` (`prisma migrate deploy`; a failed migration fails the start). Render runs `npm start`, so the dashboard needs no change. Production (Docker, `node src/app.js`) never runs it. |
| CloudWatch error shipping | Off on staging (only ships when `APP_ENV=production`) |

Frontend staging build: see [client README](https://github.com/BarcDevs/Pulse--client#staging-environment).

---

## Security

| Measure | Detail |
|---|---|
| Password hashing | bcrypt, 10 rounds |
| JWT expiration | 7 days |
| CSRF protection | Enabled |
| Rate limiting | 100 requests / 15 min per IP |
| Input validation | Joi schemas |
| SQL injection | Prevented by Prisma parameterized queries |

---

## Monitoring

| Concern | Solution |
|---|---|
| Error tracking | Sentry integration |
| Logging | Console in dev · structured JSON in production · error-level lines also shipped to CloudWatch Logs `/pulse/server-errors` (production only) |
| Health check | `GET /health` |

---

## Development Guidelines

### Code Style

- No semicolons unless syntactically required
- ESLint + Prettier enforced via pre-commit hooks
- TypeScript strict mode enabled

### Commit Convention

```
feat: add check-in streak calculation
fix: handle missing aiFeedback gracefully
chore: update Prisma schema for notifications
```

### Branch Strategy

```
main        # production-ready
develop     # integration branch
feature/*   # new features
fix/*       # bug fixes
```

---

## Troubleshooting

**Database connection fails**
- Locally: verify `DEV_DATABASE_URL` in `.env`, that `DATABASE_URL` is not set, and that the container is running (`docker compose -f docker-compose.dev.yml ps`; Docker Desktop must be started first)
- Staging: confirm the Neon project is active and not paused
- Check that `npx prisma generate` has been run after schema changes (`typecheck` and `test` do it for you)

**AI feedback not generating**
- Confirm `GEMINI_API_KEY` is valid and has quota remaining
- Check server logs for Gemini API error responses
- Feedback generation is async — allow a few seconds after check-in creation

**JWT token invalid**
- Ensure `JWT_SECRET` matches between token signing and verification
- Check that the `Authorization` header uses the `Bearer <token>` format
- Tokens expire after 7 days — request a fresh token via login

---

## License

Pulse © [Bar Cohen](https://bardevs.com)

For support or questions: [barcprodevelopments@gmail.com](mailto:barcprodevelopments@gmail.com) · [LinkedIn](https://www.linkedin.com/in/barcohendev)
