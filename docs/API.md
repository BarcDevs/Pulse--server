# Pulse API — Route Map

**Base URL:** `http://localhost:3000`
**API prefix:** `/api/{version}` (`{version}` from the required `SERVER_API_VERSION` env var, no default; production uses `v2`)

All responses follow the shape `{ message: string, data: T }`.
Error responses follow `{ message: string, error: string }`.

**Auth** = requires `accessToken` cookie (set by login)
**CSRF** = requires `x-csrf-token` header + `_csrf` cookie (both provided by login)

---

## Idempotency-Key

Optional header on `POST /forum/posts`, `POST /forum/posts/:postId/replies`, `POST /recovery-goals`, `POST /recovery-goals/:goalId/milestones` and `POST /support/contact`. Up to 64 characters of `A-Za-z0-9_-`; make one per form submission and reuse it when sending that same submission again.

- A repeat with the same key returns the result of the first request and creates nothing (support: no second email).
- The same key with different content answers `409`.
- Keys are per user and per operation (anonymous support requests share one scope) and are kept for 24 hours.
- Without the header every request creates, as before.
- `POST /support/report` is the exception: the header is required there and the request answers `400` without it.

---

## Server

### `GET /api/status`
> No auth required

**Response `200`**
```json
{ "message": "Server is running", "data": {} }
```

---

## Auth — `/api/{version}/auth`

---

### `POST /login`

**Body**
| Field      | Type    | Required | Notes                           |
|------------|---------|----------|---------------------------------|
| `email`    | string  | yes      | Valid `.com` / `.net` email     |
| `password` | string  | yes      | Min 8 chars, letter + digit     |
| `remember` | boolean | no       | Extends session cookie lifetime |

**Response `200`**
```json
{
  "message": "Login successful",
  "data": {
    "token": "eyJhbGci...",
    "_csrf": "csrf-token-string"
  }
}
```
Sets `accessToken` and `_csrf` cookies.

**Errors:** `400` validation · `401` invalid credentials

---

### `POST /signup`
> Rate limited: 5 requests per hour per IP

**Body**
| Field       | Type   | Required | Notes                       |
|-------------|--------|----------|-----------------------------|
| `firstName` | string | yes      | Alphanumeric                |
| `lastName`  | string | yes      | Alphanumeric                |
| `username`  | string | no       | Auto-generated if omitted   |
| `email`     | string | yes      | Valid `.com` / `.net` email |
| `password`  | string | yes      | Min 8 chars, letter + digit |
| `acceptTerms` | boolean | no     | `true` when the user ticked the terms and privacy policy box. Stores `termsAcceptedAt` (server time) on the user |
| `termsVersion` | string | no    | Version (date) of the terms that was shown, max 60 chars. Stored with `termsAcceptedAt`, ignored when `acceptTerms` is not `true` |
| `privacyVersion` | string | no  | Version (date) of the privacy policy that was shown, max 60 chars. Stored in its own column next to `termsVersion`, same rules |

| `acceptReminderEmails` | boolean | no | `true` when the user ticked the separate, unticked-by-default box for reminder emails. Stores `reminderEmailsConsentAt` and a secret unsubscribe token; independent of `acceptTerms` |

All consent fields are optional so older clients keep working. None of the stored columns is returned in a user response; instead every user response carries `needsTermsAcceptance` (`true` for a non-guest account with no recorded `termsAcceptedAt`, which includes every account made before consent was recorded).

**Terms gate:** an account with `needsTermsAcceptance` can read everything (`GET` routes and the chat WebSocket) but gets `403` `AUTH_TERMS_REQUIRED` on any authenticated write. Writes still open before accepting: `POST /auth/accept-terms`, `POST /users/me/delete-code`, `DELETE /users/me`, the ones the client sends on its own while the user looks around (`POST /forum/posts/:postId/view`, `POST /referral/events`, `POST /changelog/seen`), and the routes that need no session (logout, legal unsubscribe, public support). Reads never send anything of theirs to an AI: the daily observation and the weekly progress summary use the plain template. Guests are never asked.

**Response `201`**
```json
{
  "message": "User created successfully",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "string",
      "role": "USER | ADMIN",
      "image?": "string"
    }
  }
}
```

**Errors:** `400` validation or email already in use

---

### `POST /guest`
> Public, no CSRF. Rate limited: 10 new guests per hour per IP. Needs a non-empty `X-Requested-With` header (any value, e.g. `XMLHttpRequest`)

Starts an anonymous **guest** session so a visitor can check in and see the result before creating an account. No body.

Creates a user flagged `isGuest: true` with placeholder identity (`firstName`/`lastName` `Guest`, username `guest_<12 hex>`, email `<32 hex>@guest.invalid`) and a password hash nobody knows, so nobody can log in as a guest. The profile timezone is detected from the request IP (a guest never logs in, so it would otherwise stay on the default). Sets the `accessToken` cookie (same lifetime as a "remember me" login) and the `_csrf` cookie. If the visitor came from a Launch Mailer link, the `lm` token is recorded as a `guest` in the launch funnel (the cookie stays, so the later upgrade still records the registration).

Idempotent per cookie: a valid guest cookie gets the same guest back (`200`, fresh `_csrf`, the access token is **not** re-issued) instead of a second row. Requests that carry a live session do not count toward the rate limit; a missing or invalid cookie does.

**Response `201`** (new guest) or **`200`** (existing guest)
```json
{
  "message": "guest created!",
  "data": {
    "user": { "id": "string", "firstName": "Guest", "lastName": "Guest", "username": "guest_...", "email": "...@guest.invalid", "role": "USER", "isGuest": true },
    "_csrf": "string"
  }
}
```

**`X-Requested-With`:** a plain cross-site form post cannot set a custom header, so requiring it stops a foreign page from planting a guest cookie in a visitor's browser. Controlled by `REQUIRE_GUEST_HEADER` (config `auth.requireGuestHeader`, default `false`). While it is off a missing header is only logged as a warning (no IP, no cookie values) and the request proceeds. Switch it on only after the client sends the header and the warning log is quiet.

**Errors:** `403` header missing while `REQUIRE_GUEST_HEADER` is on (no guest is created), `409` the cookie belongs to a real account, `429` rate limit

**What a guest can use:** `POST/GET/PATCH /check-in`, `GET /check-in/stats`, `GET /check-in/progress-insights` (a guest always gets the plain insight, never the AI weekly summary), `GET /insight/observation`, `GET /auth/me`, `GET /auth/refresh`, `POST /auth/logout`, `POST /auth/guest/upgrade`. Every other authenticated route returns `403` (`AUTH_FORBIDDEN`, "Create an account to use this feature"). A guest is also treated as anonymous on routes with optional authentication.

**Guest limits:** at most 3 check-ins per guest (one per day). A check-in for a new day past the limit returns `403` `AUTH_FORBIDDEN` ("Guest check-in limit reached. Create an account to continue."); editing today's check-in is still allowed. A guest gets AI insights for the first submission of a check-in only: later edits (`POST` or `PATCH`) do not queue another AI run. Guests that never upgrade are deleted once they are older than the guest token lifetime plus one day (8 days in production, where the token lasts 7); the token is not extended while the guest is reused, so an active guest is never deleted. Check-ins cascade. A guest cannot log in (`POST /auth/login` refuses guest rows).

---

### `POST /guest/upgrade`
> Auth required (guest session), CSRF required. Rate limited with signup: 5 requests per hour per IP

Turns the current guest into a real account on the **same user row**, so check-ins are kept. Re-issues `accessToken` and `_csrf` (the password change revokes the guest token). **No email is sent**: the account ends in the same state as a fresh, unverified signup (`emailVerifiedAt` null), which also sends none. (Mailing a code to whatever address an anonymous visitor types would let anyone make the product email a stranger and squat their address.) Launch Mailer attribution (`registered`) is recorded here.

**Body**
| Field       | Type   | Required | Notes                                  |
|-------------|--------|----------|----------------------------------------|
| `email`     | string | yes      | Valid email                            |
| `password`  | string | yes      | Same rules as signup                   |
| `firstName` | string | no       | Alphanumeric. Stays `Guest` if omitted |
| `lastName`  | string | no       | Alphanumeric. Stays `Guest` if omitted |
| `username`  | string | no       | A random `user<digits>` name is generated if omitted, as in signup |

**Response `200`**
```json
{
  "message": "guest upgraded!",
  "data": {
    "user": { "id": "same id", "email": "new email", "isGuest": false },
    "_csrf": "string"
  }
}
```

**Errors:** `400` validation (a `.invalid` email is rejected), `401` missing or invalid session or CSRF, `403` the session is not a guest (also when a double submit already converted it), `409` email or username already taken (also when a concurrent request wins the race), `429` rate limit

---

### `GET /google`
> No auth required

Initiates the Google OAuth sign-in flow. Generates a state parameter, stores it in an httpOnly cookie (10-minute expiry), and redirects to Google's authorization page.

**Query Parameters**
| Param      | Type   | Notes                                                                                   |
|------------|--------|-----------------------------------------------------------------------------------------|
| `redirect` | string | Path to open after sign-in                                                              |
| `terms`, `privacy` | string | Terms version and privacy policy version the user accepted on the signup page (max 60 chars each, both needed). Kept in httpOnly `oauth_terms` and `oauth_privacy` cookies and written to `termsAcceptedAt`/`termsVersion`/`privacyVersion` only if the callback creates a new account (or turns a guest into one). A login to an existing account never changes them |
| `reminders` | string | `true` when the reminder-emails box was ticked next to the Google button. Needs `terms` and `privacy`; kept in an httpOnly `oauth_reminders` cookie and written only for a new account |

**Response `302`** - Redirects to Google OAuth consent screen

---

### `GET /google/callback`
> No auth required - Called by Google after user authorization

Validates the state parameter against the stored cookie, exchanges the authorization code for tokens, finds or creates the user account, and sets auth cookies.

**Guest session:** if the request carries a valid guest `accessToken` cookie (it is `Lax`, so the browser sends it on Google's redirect back), the callback decides in this order:
1. A user with this Google id already exists: sign in to it. The guest row stays: guests are never deleted.
2. A verified email/password account has the Google email: Google is linked to it and the visitor signs in to it. The guest row stays: guests are never deleted.
3. An unverified account has the Google email: Google is linked to it, as for a visitor without a guest session (see below). The guest row stays.
4. Otherwise the guest row **becomes** the Google account: same user row (check-ins kept), `isGuest: false`, Google name, email, `googleId` and picture, email verified, a random unusable password, a generated username. New cookies replace the guest ones, and Launch Mailer attribution (`registered`) is recorded.

**Unverified password account with the same email:** Google proves who owns the address, so the account is linked and marked verified, its password is replaced with an unusable one, open sessions and pending codes are dropped, and an email links to `/forgot-password` to set a new password.

A guest row that vanished or was already converted during the round trip is ignored and a new user is created. No client change is needed for the guest flow; the optional `terms` parameter on `GET /google` is how the terms acceptance is recorded.

**Query Parameters**
| Param   | Type   | Notes                              |
|---------|--------|------------------------------------|
| `code`  | string | Authorization code from Google     |
| `state` | string | State parameter for CSRF protection |

**Response `302`** - Redirects to `CLIENT_URL` with `accessToken` and `_csrf` cookies set

**Errors:** never a JSON body, the browser is redirected to `CLIENT_URL/login?oauthError=failed`

---

### `POST /accept-terms`
> Auth required (real account, not a guest) + CSRF

For accounts with `needsTermsAcceptance: true`: every new account from the current client (signup collects no consent) and accounts made before consent was recorded. The client shows the popup from the link in the refusal message.

| Field | Type | Required | Notes |
|---|---|---|---|
| `acceptTerms` | boolean | yes | Must be `true` |
| `termsVersion` | string | yes | Max 60 chars |
| `privacyVersion` | string | yes | Max 60 chars |
| `acceptReminderEmails` | boolean | no | Separate opt-in; a new opt-in after an unsubscribe starts reminders again |

**Response `200`** - `{ user }` with `needsTermsAcceptance: false`. `400` without the tick, `403` for a guest.

---

### `POST /reminders/unsubscribe`
> Public, no CSRF

The link in every reminder email carries the user's 64-character token. Takes effect at once, idempotent, keeps the first unsubscribe time in `reminderEmailsUnsubAt`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `token` | string | yes | 64 hex characters |

**Response `200`** - unsubscribed. `404` unknown token, `400` malformed token. A reminder may only be sent to a user with `reminderEmailsConsentAt` set and no `reminderEmailsUnsubAt` (`canSendReminderEmail` in `lib/authHelpers.ts`).

---

### `GET /refresh`
> Auth required (guest sessions allowed)

**Response `200`**
```json
{
  "message": "CSRF token generated",
  "data": { "_csrf": "csrf-token-string" }
}
```

**Errors:** `401` not authenticated

---

### `GET /me`
> Auth required

**Response `200`**
```json
{
  "message": "...",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "string",
      "role": "USER | ADMIN",
      "createdAt": "ISO 8601 date",
      "active": "boolean",
      "isGuest": "boolean",
      "profile?": {
        "id": "string",
        "image": "string | null",
        "timezone": "string",
        "theme": "light | dark",
        "language": "string",
        "lastCheckInAt": "ISO 8601 date | null"
      }
    }
  }
}
```

**Errors:** `401` not authenticated

---

### `POST /logout`
> CSRF required (`x-csrf-token` header), so another site can't log the user out

**Response `200`**
```json
{ "message": "Logged out successfully", "data": {} }
```
Clears the `accessToken` cookie.

---

### `POST /forgot-password`
> Rate limited: 5 requests per 15 minutes

**Body:**
```json
{ "email": "user@example.com" }
```

**Response `200`**
```json
{
  "message": "If the email exists, we sent you an OTP",
  "data": { "OTP": null }
}
```

**Dev Mode:** OTP returned in response for testing (null in production)

**Errors:** `400` validation error

**Security Note:** Returns 200 for both existent and non-existent emails to prevent user enumeration

---

### `POST /confirm-email`
> Rate limited: 5 requests per 15 minutes

**Body**
| Field   | Type   | Required | Notes                              |
|---------|--------|----------|-----------------------------------|
| `email` | string | yes      | Valid `.com` / `.net` email        |
| `OTP`   | number | yes      | 6-digit OTP from forgot-password   |

**Response `201`**
```json
{
  "message": "Email confirmed successfully",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "string",
      "role": "USER | ADMIN"
    }
  }
}
```

**Errors:** `400` invalid or expired OTP, or unknown email (same response, to prevent user enumeration)

**Security Note:** CSRF not required (stateless OTP validation)

---

### `POST /change-email`
> Auth + CSRF required · Rate limited: 5 requests per 15 minutes

Initiates an email change. Sends a 6-digit OTP to the new email address.

**Body**
| Field      | Type   | Required | Notes                       |
|------------|--------|----------|-----------------------------|
| `newEmail` | string | yes      | Valid email, not already in use |
| `password` | string | yes      | Current account password    |

**Response `200`**
```json
{
  "message": "Verification code sent to your new email address!",
  "data": { "OTP": null }
}
```

**Dev Mode:** OTP returned in response for testing (null in production)

**Errors:** `400` validation · `401` wrong password or not authenticated · `409` email already in use

---

### `POST /confirm-email-change`
> Auth + CSRF required · Rate limited: 5 requests per 15 minutes

Confirms the email change with the OTP sent to the new address. Updates the account email atomically.

**Body**
| Field | Type   | Required | Notes              |
|-------|--------|----------|--------------------|
| `OTP` | number | yes      | 6-digit OTP code   |

**Response `200`**
```json
{
  "message": "Email updated successfully!",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "new-email@example.com",
      "role": "USER | ADMIN"
    }
  }
}
```

**Errors:** `400` invalid/expired OTP or no pending change · `401` not authenticated

---

### `POST /verify-reset-code`
> Rate limited: 5 requests per 15 minutes

Step 2 of the reset flow: checks the code without consuming it, so the client can confirm it before asking for a new password. A wrong code counts toward the same attempt limit as `PUT /reset-password`.

**Body**
| Field     | Type   | Required | Notes                            |
|-----------|--------|----------|----------------------------------|
| `email`   | string | yes      | Email the code was sent to       |
| `userOTP` | number | yes      | 6-digit OTP from forgot-password |

**Response `200`**
```json
{ "message": "Code verified", "data": {} }
```

**Errors:** `400` invalid/expired OTP, or unknown email (same error, so accounts can't be probed)

---

### `PUT /reset-password`
> Rate limited: 5 requests per 15 minutes

**Body**
| Field         | Type   | Required | Notes                                        |
|---------------|--------|----------|----------------------------------------------|
| `email`       | string | yes      | Valid `.com` / `.net` email                  |
| `newPassword` | string | yes      | Min 8 chars, requires letter + digit (special chars allowed) |
| `userOTP`     | number | yes      | 6-digit OTP from forgot-password             |

**Response `200`**
```json
{
  "message": "Password has changed successfully",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "string",
      "role": "USER | ADMIN"
    }
  }
}
```

**Errors:** `400` invalid or expired OTP

**Security Note:** CSRF not required (stateless OTP validation) · A non-existent email gets the same `400` as a wrong code, to prevent user enumeration

---

## Support — `/api/{version}/support`

---

### `POST /contact`
> Public. Rate limited: 5 requests per 15 minutes per IP

No `accessToken` and no CSRF token required (same as login/signup). If a valid `accessToken` cookie is present, the signed-in user's account email is used as the sender and the body `email` is ignored. The message is first stored as a `SupportTicket` (status `NEW`, linked to the signed-in user when there is one), then emailed to `SUPPORT_EMAIL` (default `support@pulserehab.app`) with `Reply-To` set to the sender and the ticket id in the body. If the email fails the ticket is kept and the request returns `500`.

| Field     | Type   | Required        | Notes                                                                       |
|-----------|--------|-----------------|-----------------------------------------------------------------------------|
| `topic`   | string | yes             | `account` `billing` `technical` `privacy` `careTeam` `feedback` `other`     |
| `message` | string | yes             | trimmed, 1-2000 chars                                                       |
| `email`   | string | when logged out | valid email                                                                 |

```json
{
  "topic": "technical",
  "message": "The dashboard will not load",
  "email": "visitor@example.com"
}
```

**Response `200`**
```json
{
  "message": "Support message sent",
  "data": {}
}
```

**Errors:** `400` validation error (bad topic/message/email, or no `email` when logged out) · `429` rate limit exceeded · `500` email delivery failed (the ticket is still stored)

---

### `GET /tickets`
> Auth required, `ADMIN` role only. No CSRF (read)

Newest first, cursor paginated. Tickets hold personal data (sender email, message), so only admins read them.

| Query    | Type    | Notes                                                    |
|----------|---------|----------------------------------------------------------|
| `status` | string  | optional, `NEW` `ANSWERED` `CLOSED`                      |
| `limit`  | integer | optional, 1-100, default 20                              |
| `cursor` | string  | optional, the `nextCursor` of the previous page          |

**Response `200`**
```json
{
  "message": "Support tickets fetched",
  "data": {
    "items": [
      {
        "id": "uuid",
        "topic": "technical",
        "message": "The dashboard will not load",
        "senderEmail": "visitor@example.com",
        "userId": "uuid or null",
        "status": "NEW",
        "createdAt": "2026-10-21T10:00:00.000Z",
        "updatedAt": "2026-10-21T10:00:00.000Z",
        "closedAt": null
      }
    ],
    "nextCursor": "uuid or null"
  }
}
```

`nextCursor` is `null` on the last page. `userId` is `null` for visitors who were not signed in and for accounts that were purged.

**Errors:** `400` invalid `status`, `limit` or `cursor` · `401` not signed in · `403` not an admin · `404` unknown `cursor`

---

### `GET /tickets/:ticketId`
> Auth required, `ADMIN` role only

Returns the ticket as above plus `replies` (oldest first): `{ id, ticketId, body, sentByUserId, sentAt }`.

**Errors:** `401` not signed in · `403` not an admin · `404` ticket not found

---

### `GET /claude/tickets`
> Server-to-server. Requires `Authorization: Bearer <SUPPORT_READER_SECRET>`. Rate limited: 30 valid reads per 15 minutes in total, and 10 failed (401) attempts per 15 minutes per IP (requests with a valid secret are never counted)

For the Claude support-ticket reader. The credential is accepted on the reader routes only (this one, the single ticket and `GET /chat/claude/guardrail-stats`), and no other credential works here. Same `status`, `limit` and `cursor` query as `GET /tickets`.

**Response `200`**
```json
{
  "message": "Support tickets fetched",
  "data": {
    "items": [
      {
        "id": "uuid",
        "topic": "technical",
        "createdAt": "2026-10-21T10:00:00.000Z",
        "status": "NEW",
        "excerpt": "The first 120 characters of the message with emails, phones, long numbers and links redacted, then ...",
        "senderEmail": "v***@example.com"
      }
    ],
    "nextCursor": "uuid or null"
  }
}
```

No user id, no full message and no full email are returned.

**Errors:** `400` invalid query · `401` secret missing or wrong, or `SUPPORT_READER_SECRET` unset or under 16 chars on the server · `429` rate limit exceeded

---

### `GET /claude/tickets/:ticketId`
> Server-to-server. Requires `Authorization: Bearer <SUPPORT_READER_SECRET>`. Same rate limit as `GET /claude/tickets`

One ticket for the Claude reader, with the full message instead of an excerpt. The credential is accepted on this route only.

**Response `200`**
```json
{
  "message": "Support ticket fetched",
  "data": {
    "id": "uuid",
    "topic": "technical",
    "createdAt": "2026-10-21T10:00:00.000Z",
    "status": "NEW",
    "message": "The full message with emails, phones and long numbers redacted; links cut to domain and the first path segment when it reads as a page name",
    "senderEmail": "v***@example.com"
  }
}
```

Emails become `[email]`, phone-like and 9+ digit runs become `[number]`. A link such as `https://app.example.com/goals/abc?token=x` becomes `app.example.com/goals`. Names and addresses are not caught. No replies, no user id and no full email are returned.

**Errors:** `401` secret missing or wrong, or `SUPPORT_READER_SECRET` unset or under 16 chars on the server · `404` ticket not found · `429` rate limit exceeded

---

**Retention:** a daily job deletes `CLOSED` tickets 6 months after `closedAt` and tickets never closed 24 months after `createdAt` (replies go with the ticket). An account purge keeps its tickets with `userId` null until then.

---

## AI Model — `/api/{version}/ai`

### `GET /model`
> Public for now (to be locked to the admin dashboard). Rate limited: 30 requests per minute per IP (prod)

Returns the models running now. Names only, never keys. Always `200`.

```json
{
  "checkIn": { "chain": [{ "provider": "openai", "model": "gpt-6.2-sol" }, { "provider": "google", "model": "gemini-3.1-flash-lite" }] },
  "chat": { "status": "ok", "primary": { "provider": "openai", "model": "gpt-6.2-sol" }, "fallback": { "provider": "google", "model": "gemini-3.1-flash-lite" } }
}
```

`checkIn.chain` is the order the server tries providers (primary first, providers without an API key are left out). `chat.status` is `ok`, `disabled` (chat service not configured) or `unavailable` (no answer within 3 seconds); `primary` and `fallback` (`null` when none) exist only with `ok`.

---

## Chat, Claude reader — `/api/{version}/chat`

### `GET /claude/guardrail-stats`
> Server-to-server. Requires `Authorization: Bearer <SUPPORT_READER_SECRET>`, with the same rate limits as `GET /support/claude/tickets`

Counts the chat guardrail results of the last `days` (1 to 365, default 7), today included. Anonymous: no user, conversation or text.

**Response `200`**
```json
{
  "data": {
    "since": "2026-12-18",
    "user_text": { "passed": 9, "failed": 1 },
    "reply": { "passed": 8, "failed": 1 },
    "fallback_reply": { "passed": 0, "failed": 0 },
    "rules": [{ "check_type": "reply", "rule": "diagnosis", "count": 1 }],
    "passed_reply_suspicion": [{ "score": 0, "count": 7 }, { "score": 2, "count": 1 }]
  }
}
```

`reply` includes the fallback model's replies. `failed` means a keyword rule matched. `passed_reply_suspicion` counts the replies that passed by a rule-based score from 0 to 3: high means worth a look, not wrong.

> **Worth knowing:** a good answer to a medical question also scores high. Follow how the number changes from week to week; do not read it as the number of misses.

**Errors:** `400` invalid `days` · `401` missing or wrong secret · `429` too many requests · `502`/`503` chat failed or is off

---

## Launch Funnel — `/api/{version}/launch-funnel`

Before storing a code (on `/open`, and again from the cookie at guest creation and signup) the server asks the Launch Mailer whether it issued it (`GET https://launch.bardevs.com/api/funnel-codes/<code>` with `LAUNCH_FUNNEL_SECRET`, 3s timeout). A code it did not issue is dropped silently; `/open` still answers 204. If the Mailer cannot answer or the secret is unset, nothing is stored.

Attribution for the Launch Mailer (preflight) emails. Launch email links to the app carry `?lm=<token>`, an opaque random per-subscriber id. The table stores only that token, never a user id or email.

---

### `POST /open`
> Public. Rate limited: 30 requests per hour per IP (prod)

No `accessToken` and no CSRF token required (the visitor has no session yet). Records the token as opened and sets an httpOnly `launch_token` cookie (90 days, `SameSite=Lax`). The next signup, by email or by Google, records the same token as registered and clears the cookie.

| Field   | Type   | Required | Notes                                          |
|---------|--------|----------|------------------------------------------------|
| `token` | string | yes      | the `lm` query param, 16-128 chars of `A-Za-z0-9_-` |

**Response `204`** (no body)

**Errors:** `400` token missing or malformed · `429` rate limit exceeded

---

### `GET /`
> Server-to-server. Requires `Authorization: Bearer <LAUNCH_FUNNEL_SECRET>`

**Response `200`** (bare JSON, no `message`/`data` envelope)
```json
{
  "opened": ["<lm token>", "<lm token>"],
  "guests": ["<lm token>"],
  "registered": ["<lm token>"]
}
```

Distinct tokens. Every `guests` and `registered` token is also in `opened`. A guest who later upgrades is in both lists; a visitor who signs up directly is only in `registered`.

**Errors:** `401` secret missing or wrong, or `LAUNCH_FUNNEL_SECRET` unset or under 16 chars on the server (no data is returned)

Rate limit error shape (every rate-limited endpoint): `{ "message": "...", "error": [{ "statusType": "Too Many Requests", "statusCode": 429, "code": "TOO_MANY_REQUESTS", "error": "..." }] }`

---

## Changelog — `/api/{version}/changelog`

The "what's new" popup. One entry per client version with changes users can see, each item in Hebrew and English. Entries live in `src/constants/changelogEntries.ts` and are synced into `ChangelogEntry` at server boot (the file is the source of truth: a removed entry is deleted). Each user has `lastSeenChangelogKey`, the newest entry they closed. An entry published before the account was made is never shown, so new users start clean.

---

### `GET /unseen?clientVersion=1.47.0`
> Guest or registered user.

`clientVersion` is the client build (`major.minor.patch`, each part 0-999). Returns entries newer than the last one the user closed, published after the account was made, and no newer than `clientVersion` (the server ships before the client). Newest first, at most 5.

**Response `200`**
```json
{
  "message": "Unseen changelog fetched",
  "data": [
    {
      "version": "1.47.0",
      "publishedAt": "2026-12-10T12:00:00.000Z",
      "items": [{ "he": "...", "en": "..." }]
    }
  ]
}
```

**Errors:** `400` missing or invalid `clientVersion` · `401` not authenticated

---

### `POST /seen`
> Guest or registered user. Returns 204.

Body `{ "version": "1.47.0" }`, the newest version the popup showed. Moves `lastSeenChangelogKey` forward only: a repeat or an older version does nothing. `400` for an invalid version.

---

## Referral — `/api/{version}/referral`

Records where a user came from. A shared link may carry `?ref=<source>`, `utm_source` and `utm_campaign`: all three are optional, any mix (or none) is fine. The client sends what the link has, the server keeps it in a cookie, and the first user created afterwards is stored with it in `UserReferral` (one row per user, first touch wins). A referral row is never deleted: when its user is purged, it stays with no user.

---

### `POST /events`
> Guest or registered user. Rate limited: 60 requests per hour per IP (prod). Returns 204.

Body `{ "type": "saveDialog" | "dashboard" | "formShown" | "sliderMoved" | "submitted" | "submitFailed" }`. The last four are the steps of the guest page `/start`: each call stores one anonymous `StartFunnelEvent` row (step, link label, time, no user id), for every visitor. `GET /referral/start-funnel` (`ADMIN`, optional `from`/`to`) returns their totals, without test and check sources. For the other two: Stores the first time the user reached that step on their `UserReferral` row (`saveDialogAt`, `dashboardAt`). A user with no referral, and a repeat, do nothing. `400` for another `type`.

### `POST /`
> Public. Rate limited: 30 requests per hour per IP (prod)

Each call also stores one `ReferralVisit` row (source values only, no visitor id), so visits that never create a user are counted.

No `accessToken` and no CSRF token required (the visitor has no session yet). Sets an httpOnly `referral_source` cookie (90 days, `SameSite=Lax`) holding the values as JSON. The cookie is cleared once it is stored: on `POST /auth/guest` (a newly created guest), `POST /auth/signup`, the guest upgrade, and a Google sign-in that creates or converts an account. A login to an existing account never records it.

| Field         | Type   | Required | Notes                                                              |
|---------------|--------|----------|--------------------------------------------------------------------|
| `source`      | string | no       | the `ref` query param; trimmed and lowercased, 1-60 chars of `a-z0-9_.-` |
| `utmSource`   | string | no       | the `utm_source` query param, same format                          |
| `utmCampaign` | string | no       | the `utm_campaign` query param, same format                        |

At least one of the three is required.

**Response `204`** (no body)

**Errors:** `400` a value malformed, or none given · `429` rate limit exceeded

---

### `GET /stats`
> Auth required, role `ADMIN`

| Query  | Type              | Notes                                          |
|--------|-------------------|------------------------------------------------|
| `from` | ISO date or time  | only users referred at or after it (default: all) |
| `to`   | ISO date or time  | only users referred at or before it (default: now) |

**Response `200`**
```json
{
  "message": "Referral stats fetched",
  "data": [
    {
      "source": "reddit-post1",
      "utmSource": "reddit",
      "utmCampaign": null,
      "total": 14,
      "guests": 4,
      "registered": 8,
      "verified": 6,
      "deleted": 2
    }
  ]
}
```

One row per distinct `source` + `utmSource` + `utmCampaign` (null when the link did not carry it), busiest first. `guests` are still guests, `registered` are real accounts (a guest who upgraded counts here), `verified` have a confirmed email, and `deleted` are rows whose user was purged (a guest cleaned up after its token expired, or a deleted account): they still count in `total`. Counts only, no user data.

Until an admin exists in the app, read the same numbers with `npm run referral:stats -- [--from=YYYY-MM-DD] [--to=YYYY-MM-DD]` (temporary tool, `src/cli/referralStats.ts`; it queries whichever database the environment points at). In production it runs inside the server container over SSM: `docker exec pulse-app node src/cli/referralStats.js [--from=...] [--to=...]`.

### GET /referral/funnel (admin)

Cookie, role `ADMIN`. Optional `from` / `to` (same as `/referral/stats`). Returns an array, one item per `source` (`(none)` when a link carried none), busiest first: `visits`, `guests`, `checkedIn`, `saveDialog`, `signedUp`, `dashboard` (a user counts at every step up to the furthest one reached; `saveDialog` counts only guests who asked to save), `noCheckIn`, `returnedD1`, `returnedD7` (a check-in on the UTC day 1 or 7 after entry), `signedUpGoogle`, `signedUpEmail`, `emailVerified`, `medianHoursToSignup`, and `referrals[]` (shortened 8-char id, `createdAt`, `furthestStep`, `signupMethod`, `emailVerified`, `checkIns`, `hoursToSignup`, `returnedD1`, `returnedD7`). Sources whose name contains `test` or `check` (any case) are left out. No emails or names. Read-only.

**Errors:** `400` a bad date, or `from` after `to` · `401` · `403` not an admin

---

## Users — `/api/{version}/users`

---

### `PATCH /me`
> Auth + CSRF required

**Body** _(all fields optional)_
| Field       | Type   | Notes                       |
|-------------|--------|----------------------------|
| `firstName` | string | Min 1, max 100 chars        |
| `lastName`  | string | Min 1, max 100 chars        |
| `username`  | string | Min 3, max 30 alphanumeric  |

**Response `200`**
```json
{
  "message": "User updated successfully",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "role": "USER | ADMIN"
    }
  }
}
```

**Errors:** `400` validation · `401` not authenticated · `409` email/username already in use

---

### `PATCH /password`
> Auth + CSRF required · Rate limited: 5 requests per 15 minutes per user

**Body**
| Field             | Type   | Required | Notes                        |
|-------------------|--------|----------|------------------------------|
| `currentPassword` | string | yes      | User's current password      |
| `newPassword`     | string | yes      | Min 8 chars, letter + digit  |

**Response `200`**
```json
{
  "message": "Password updated successfully",
  "data": {
    "user": {
      "id": "string",
      "firstName": "string",
      "lastName": "string",
      "username": "string",
      "email": "string",
      "role": "USER | ADMIN"
    }
  }
}
```

**Errors:** `400` validation · `401` invalid current password or not authenticated

---

### `POST /me/delete-code`
> Auth + CSRF required · Rate limited: 5 requests per 15 minutes per user

Emails a 6-digit code to the account's address. Deleting the account requires it, so a stolen
session alone can't delete the account; it also works for Google-only users, who have no known
password.

**Response `200`**
```json
{ "message": "Verification code sent to your email address!", "data": { "OTP": null } }
```
`OTP` is only filled in development.

**Errors:** `401` not authenticated · `429` too many codes requested

---

### `DELETE /me`
> Auth + CSRF required

Deactivates the account now; it's permanently deleted after 30 days unless the user logs back in. Rate limited to 5 requests per user per 15 minutes. Once it is permanently deleted, signing in no longer restores it; chat history is erased right after, and retried daily if the chat service is down. The user's posts are deleted with it; their replies on other users' posts stay, returned with `author.user.username` `deleted-user` and `authorId` `null`.

**Body**
| Field | Type   | Required | Description                        |
|-------|--------|----------|------------------------------------|
| `OTP` | number | yes      | Code from `POST /me/delete-code`   |

**Response `200`**
```json
{ "message": "Account scheduled for deletion", "data": null }
```
Clears the auth cookies.

**Errors:** `400` missing, wrong or expired code (5 wrong codes void it) · `401` not authenticated

---

## Forum — `/api/{version}/forum`

The forum is for signed-in users only: every endpoint, reads included, needs a session.

---

### `GET /posts`
> Auth required

**Query**
| Param      | Type   | Notes                                       |
|------------|--------|---------------------------------------------|
| `limit`    | number | Max 100                                     |
| `page`     | number | Offset paging; slows on deep pages          |
| `cursor`   | string | Id of the last post you have (`pagination.nextCursor`). Replaces `page` when set. Keyset paging, constant cost at any depth |
| `filter`   | string | `newest` · `popular` (most views) · `hot` (most replies, from the stored `Post.replyCount`) · `unanswered` |
| `search`   | string | Search title, body, category, tags, author name (case-insensitive) |
| `tag`      | string | Filter by tag name                          |
| `category` | string | Filter by category                          |

**Response `200`**
```json
{
  "message": "N posts found",
  "data": {
    "items": [
      {
        "id": "string",
        "title": "string",
        "body": "string",
        "category": "string",
        "views": 0,
        "shareCount": 0,
        "_count": { "replies": 0, "likes": 0 },
        "tags": [{ "id": "string", "slug": "string", "label": { "en": "string", "he": "string | null" } }],
        "replies": []
      }
    ],
    "pagination": { "total": 0, "page": 1, "limit": 10, "hasMore": true, "nextCursor": "string | null" }
  }
}
```

**Cursor paging.** Pass `nextCursor` back as `cursor` to get the next page. `nextCursor` is the id of the last item
when `hasMore` is true, otherwise `null`. In cursor mode `hasMore` means the page came back full, so the last page can
be followed by one empty page. Sorting has a fixed tie-break on `id`, so no post is skipped or repeated.

Rules: `cursor` and `page` together → `400`; `cursor` with `filter=hot` or `filter=popular` → `400` (those sort by counters that
change while scrolling, so they stay on `page`); a `cursor` that does not exist (for example the post was deleted) → `404`:
the error has `code: "NOT_FOUND"` and `params: { resource: "Cursor" }` (match on those, not on the message text; a missing post is the same code with `resource: "Post"`), so restart from the first page. `GET /posts/saved` takes no cursor. `page` still works everywhere and
also returns `nextCursor`.

**Errors:** `404` no posts found

---

### `GET /posts/categories`
> Auth required

**Response `200`**
```json
{
  "message": "N categories found",
  "data": [
    { "category": "therapy", "count": 12 },
    { "category": "wellness", "count": 8 }
  ]
}
```

**Errors:** none (returns empty array when no posts)

---

### `POST /posts`
> Auth + CSRF required

**Body**
| Field      | Type     | Required |
|------------|----------|----------|
| `title`    | string   | yes      |
| `body`     | string   | yes      |
| `category` | string   | yes      |
| `tags`     | string[] | yes      | max 5 names, 1-20 chars each. A tag is matched by slug, English name or Hebrew name. One that matches none is created, flagged `needsTranslation` (its English and Hebrew names hold the typed text), and then listed by `GET /forum/tags` |
| `isAnonymous` | boolean | no    | Post anonymously (author shown as `anonymous`; anyone but the writer gets a placeholder `authorId`). Omitted = the user's last choice (default `false`, i.e. named). Fixed at creation. Sending it also remembers it as the next default |

**Response `200`**
```json
{
  "message": "Post created successfully",
  "data": {
    "id": "string",
    "title": "string",
    "body": "string",
    "category": "string",
    "views": 0,
    "shareCount": 0,
    "_count": { "replies": 0, "likes": 0 },
    "tags": [{ "id": "string", "slug": "string", "label": { "en": "string", "he": "string | null" } }],
    "replies": []
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF

---

### `GET /posts/:postId`
> Auth required

**Query**
| Param   | Type   | Notes                                                |
|---------|--------|------------------------------------------------------|
| `limit` | number | Max inline replies to embed in response. Default: 10. Use `GET /posts/:postId/replies` for full pagination. |

**Response `200`**
```json
{
  "message": "Post <id> found",
  "data": {
    "id": "string",
    "title": "string",
    "body": "string",
    "category": "string",
    "views": 0,
    "shareCount": 0,
    "_count": { "replies": 0, "likes": 0 },
    "tags": [{ "id": "string", "slug": "string", "label": { "en": "string", "he": "string | null" } }],
    "replies": [{ "id": "string", "body": "string" }]
  }
}
```

**Errors:** `404` post not found

---

### `PUT /posts/:postId`
> Auth + CSRF required · Owner only

**Body** _(all fields optional)_
| Field      | Type     |
|------------|----------|
| `title`    | string   |
| `body`     | string   |
| `category` | string   |
| `tags`     | string[] | max 5 names, 1-20 chars each. A tag is matched by slug, English name or Hebrew name. One that matches none is created, flagged `needsTranslation` (its English and Hebrew names hold the typed text), and then listed by `GET /forum/tags` |

**Response `200`**
```json
{
  "message": "Post <id> updated",
  "data": {
    "id": "string",
    "title": "string",
    "body": "string",
    "category": "string",
    "views": 0,
    "shareCount": 0,
    "_count": { "replies": 0, "likes": 0 },
    "tags": [{ "id": "string", "slug": "string", "label": { "en": "string", "he": "string | null" } }],
    "replies": []
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `403` not the post owner

---

### `DELETE /posts/:postId`
> Auth + CSRF required · Owner only

**Response `200`**
```json
{ "message": "Post <id> deleted!", "data": {} }
```

**Errors:** `401` not authenticated or invalid CSRF · `403` not the post owner

---

### `POST /posts/:postId/share`
> Auth required

Increments a post's share count. Rate limited to 1 request per IP per post per hour.

**Response `200`**
```json
{
  "message": "Post <id> shared",
  "data": { "shareCount": 1 }
}
```

**Errors:** `404` post not found, `429` rate limit exceeded

---

### `POST /posts/:postId/view`
> Auth + CSRF required

Records that the current user opened a post. Counts one view per profile per post per rolling 24 hours
(`POST_VIEW_WINDOW_MS`), measured from the last counted view. The author's own views are not counted. A
repeat inside the window is accepted and ignored, so the response never tells the caller whether it
counted, and nothing about who viewed is stored beyond the profile/post pair or exposed anywhere.
Fire it once when the post detail page opens; `GET /posts/:postId` does not count views.

**Response `200`**
```json
{
  "message": "View of post <id> recorded",
  "data": null
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` post not found · `429` more than one request for this post from this user within an hour (the first one is the one that counts)

---

### `POST /posts/:postId/like`
> Auth + CSRF required

Toggles like on a post. Calling once likes; calling again unlikes.

**Response `200`**
```json
{
  "message": "Post liked | Post unliked",
  "data": { "liked": true, "likes": 42 }
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` post not found

---

### `POST /posts/:postId/save`
> Auth + CSRF required

Toggles save on a post. Calling once saves; calling again unsaves.

**Response `200`**
```json
{
  "message": "Post saved | Post unsaved",
  "data": { "saved": true }
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` post not found

---

### `GET /posts/saved`
> Auth required

Returns the current user's saved posts. Supports the same pagination query params as `GET /posts`.

**Query**
| Param   | Type   | Notes   |
|---------|--------|---------|
| `limit` | number | Max 100 |
| `page`  | number |         |

**Response `200`**
```json
{
  "message": "N saved posts found",
  "data": [{ "id": "string", "title": "string", "body": "string" }]
}
```

**Errors:** `401` not authenticated

---

### `GET /posts/:postId/replies`
> Auth required

**Query**
| Param   | Type   | Notes                                 |
|---------|--------|---------------------------------------|
| `limit` | number | Replies per page. Default: 10         |
| `page`  | number | Page number (requires `limit`)        |
| `cursor` | string | Id of the last reply you have (`pagination.nextCursor`). Replaces `page` when set. Same rules as `GET /posts` |

**Response `200`**
```json
{
  "message": "N Replies for post <id> found",
  "data": {
    "items": [
      {
        "id": "string",
        "body": "string",
        "author": { "id": "string", "username": "string" },
        "createdAt": "ISO date",
        "_count": { "likes": 0 }
      }
    ],
    "pagination": { "total": 0, "page": 1, "limit": 10, "hasMore": true, "nextCursor": "string | null" }
  }
}
```

A reply whose author's account was purged has `authorId: null` and a placeholder author (`username: "deleted-user"`, empty names). It can't be edited or deleted.

**Errors:** `404` no replies found

---

### `POST /posts/:postId/replies`
> Auth + CSRF required

**Body**
| Field  | Type   | Required |
|--------|--------|----------|
| `body` | string | yes      |
| `isAnonymous` | boolean | no |

`isAnonymous` works as on `POST /posts`: omitted means the user's last choice, and it is fixed once the reply is created.

**Response `200`**
```json
{
  "message": "Reply created successfully",
  "data": {
    "id": "string",
    "body": "string",
    "authorId": "string",
    "postId": "string",
    "createdAt": "ISO date"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF

---

### `PUT /posts/:postId/replies/:replyId`
> Auth + CSRF required · Owner only

**Body** _(all fields optional)_
| Field  | Type   |
|--------|--------|
| `body` | string |

**Response `200`**
```json
{
  "message": "Reply <id> updated",
  "data": {
    "id": "string",
    "body": "string",
    "authorId": "string",
    "postId": "string",
    "updatedAt": "ISO date"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `403` not the reply owner

---

### `DELETE /posts/:postId/replies/:replyId`
> Auth + CSRF required · Owner only

**Response `200`**
```json
{ "message": "Reply <id> deleted", "data": {} }
```

**Errors:** `401` not authenticated or invalid CSRF · `403` not the reply owner

---

### `POST /posts/:postId/replies/:replyId/like`
> Auth + CSRF required

Toggles like on a reply.

**Response `200`**
```json
{
  "message": "Reply liked | Reply unliked",
  "data": { "liked": true, "likes": 5 }
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` reply not found

---

### `GET /tags`
> Auth required

**Query**
| Param    | Type   | Notes          |
|----------|--------|----------------|
| `limit`  | number | Max 100; omit for all tags |
| `page`   | number |                |
| `filter` | string | `popular`      |
| `search` | string | Search by name |

**Response `200`**
```json
{
  "message": "N tags found",
  "data": [
    {
      "id": "string",
      "slug": "string",
      "label": { "en": "string", "he": "string | null" },
      "description?": "string",
      "posts?": "number",
      "followers?": "number"
    }
  ]
}
```

**Errors:** `404` no tags found

---

### `GET /tags/:tagId`
> Auth required

**Response `200`**
```json
{
  "message": "Tag <id> found",
  "data": {
    "id": "string",
    "slug": "string",
    "label": { "en": "string", "he": "string | null" },
    "description?": "string",
    "posts?": "number",
    "followers?": "number"
  }
}
```

**Errors:** `404` tag not found

---

### `POST /tags/unknown`

Not used by the client: unknown tags on a post are created instead.
> Auth + CSRF required

Reports a tag name the client could not find in the system. Server upserts the attempt — increments count on repeat.

**Headers**
| Header          | Value                |
|-----------------|----------------------|
| `x-csrf-token`  | CSRF token from login |

**Body**
| Field      | Type   | Required | Notes       |
|------------|--------|----------|-------------|
| `tagName`  | string | yes      | Max 100 chars |

**Response `200`**
```json
{ "message": "Tag attempt recorded", "data": {} }
```

**Errors:** `400` validation · `401` unauthenticated / missing CSRF

---

### `GET /tags/unknown`
> Auth + Admin role required

Returns all unknown tag attempts sorted by count descending. Used to discover popular tags users want that don't exist yet.

**Response `200`**
```json
{
  "message": "N unknown tag attempts",
  "data": [
    {
      "id": "string",
      "tagName": "string",
      "count": 5,
      "lastSeenAt": "2026-05-20T11:00:00.000Z",
      "createdAt": "2026-05-01T09:00:00.000Z"
    }
  ]
}
```

**Errors:** `401` unauthenticated · `403` not an admin

---

### `GET /recommendations`

Returns pre-computed post recommendations based on the user's latest check-in.

**Auth:** Required

**Query**
| Param  | Type   | Notes                                     |
|--------|--------|-------------------------------------------|
| `type` | string | Recommendation type. Only `feed` supported |

**Response `200`**
```json
{
  "message": "Recommendations retrieved successfully",
  "data": {
    "status": "ready | processing",
    "isStale": false,
    "posts": [
      {
        "id": "string",
        "userId": "string",
        "username": "string",
        "firstName": "string",
        "lastName": "string",
        "actionKey": "recommendations.action.postedAbout",
        "actionParams": { "category": "fitness" },
        "timestamp": "2026-05-29T00:00:00.000Z"
      }
    ],
    "generatedAt": "2026-05-29T00:00:00.000Z",
    "basedOnCheckInId": "string"
  }
}
```

`status: "processing"` — recommendations are being generated; `posts` will be empty or stale.  
`isStale: true` — posts shown are from a previous check-in snapshot; fresh results pending.

**i18n action keys** — render via `t(actionKey, actionParams)`:

| `actionKey` | `actionParams` | Example output |
|---|---|---|
| `recommendations.action.askedQuestion` | — | "asked a question" |
| `recommendations.action.sharedProgress` | — | "shared their progress" |
| `recommendations.action.postedAbout` | `{ category: string }` | "posted about fitness" |
| `recommendations.action.sharedPost` | — | "shared a post" |

**Errors:** `401` unauthenticated

---

## Check-In — `/api/{version}/check-in`

**AI insights are generated after the response.** `POST /` and `PATCH /` return as soon as the check-in is stored and queue a job (`CheckInAiJob`, one per check-in) that generates the insights and recommendations. Every check-in carries `insightsStatus`:

| Value | Meaning |
|-------|---------|
| `pending` | The job is queued or running; `insights` is empty or from an earlier submit. Poll `GET /?limit=1` (about every 3 s) until it is `ready`. |
| `ready` | Nothing more will arrive: the job finished, gave up after 2 attempts (a failed AI call still stores the template fallback insight), or the check-in predates the queue. |

Re-submitting today's check-in re-queues the job and returns `pending` again; insights are replaced, never duplicated (one per check-in and type). A job interrupted by a restart is picked up again after 2 minutes.

---

### `GET /`
> Auth required

**Query**
| Param   | Type   | Notes   |
|---------|--------|---------|
| `limit` | number | 1 – 100 |

**Response `200`**
```json
{
  "message": "...",
  "data": [
    {
      "id": "string",
      "userId": "string",
      "checkInDate": "ISO 8601 date",
      "moodScore": 7,
      "painLevel": 3,
      "activities": ["walking", "stretching"],
      "notes?": "string",
      "createdAt": "ISO 8601 date",
      "updatedAt?": "ISO 8601 date | null",
      "insights": [
        { "id": "string", "type": "string", "content": "string" }
      ],
      "insightsStatus": "pending | ready"
    }
  ]
}
```

**Errors:** `401` not authenticated

---

### `POST /`
> Auth + CSRF required · Creates or updates today's check-in (idempotent). Falls back to update if check-in already exists.

**Body**
| Field        | Type     | Required | Notes                          |
|--------------|----------|----------|--------------------------------|
| `moodScore`  | number   | yes      | 1 – 10                         |
| `painLevel`  | number   | yes      | 1 – 10                         |
| `energyLevel`| number   | no       | 1 – 10                         |
| `activities` | string[] | yes      | Min 1 item, each max 100 chars |
| `notes`      | string   | no       | Max 500 chars                  |

**Response `201` (new check-in created)**
```json
{
  "message": "Check-in created successfully",
  "data": {
    "id": "string",
    "userId": "string",
    "checkInDate": "ISO 8601 date",
    "moodScore": 7,
    "painLevel": 3,
    "activities": ["walking", "stretching"],
    "notes?": "string",
    "createdAt": "ISO 8601 date",
    "updatedAt": null,
    "insights": [
      { "id": "string", "type": "string", "content": "string" }
    ],
    "insightsStatus": "pending | ready"
  }
}
```

**Response `200` (existing check-in updated)**
```json
{
  "message": "Check-in updated successfully",
  "data": {
    "id": "string",
    "userId": "string",
    "checkInDate": "ISO 8601 date",
    "moodScore": 7,
    "painLevel": 3,
    "activities": ["walking", "stretching"],
    "notes?": "string",
    "createdAt": "ISO 8601 date",
    "updatedAt": "ISO 8601 date",
    "insights": [
      { "id": "string", "type": "string", "content": "string" }
    ],
    "insightsStatus": "pending | ready"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF

---

### `PATCH /`
> Auth + CSRF required · Updates today's check-in. Returns `404` if none exists — use `POST` to create.

**Body** (at least one field required)
| Field        | Type     | Required | Notes                          |
|--------------|----------|----------|--------------------------------|
| `moodScore`  | number   | no       | 1 – 10                         |
| `painLevel`  | number   | no       | 1 – 10                         |
| `energyLevel`| number   | no       | 1 – 10                         |
| `activities` | string[] | no       | Min 1 item, each max 100 chars |
| `notes`      | string   | no       | Max 500 chars, nullable        |

**Response `200`**
```json
{
  "message": "...",
  "data": {
    "id": "string",
    "userId": "string",
    "checkInDate": "ISO 8601 date",
    "moodScore": 9,
    "painLevel": 3,
    "activities": ["walking", "meditation"],
    "notes?": "string",
    "createdAt": "ISO 8601 date",
    "updatedAt": "ISO 8601 date",
    "insights": [
      { "id": "string", "type": "string", "content": "string" }
    ],
    "insightsStatus": "pending | ready"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `404` no check-in found for today

---

### `GET /stats`
> Auth required

**Response `200`**
```json
{
  "message": "...",
  "data": {
    "totalCheckIns": 10,
    "averageMoodScore": 6.5,
    "averagePainLevel": 3.2,
    "averageEnergyLevel": 6.1,
    "topActivities": ["walking", "stretching"],
    "currentStreak": 3,
    "longestStreak": 7
  }
}
```

**Errors:** `401` not authenticated

---

### `GET /progress-insights`
> Auth required · No CSRF needed (read-only)

Generates a human-readable summary of recovery progress by comparing the last 7 days against the previous 7 days. Includes trend classification, metric deltas, and highlights.

**Response `200`**
```json
{
  "message": "Progress insights generated",
  "data": {
    "summary": "Your mood improved this week, averaging 8.0 compared to 6.0. Activity consistency increased to 80%.",
    "trend": "improving",
    "highlights": {
      "improvements": ["mood improvement", "pain reduction"],
      "regressions": []
    },
    "period": {
      "currentStart": "ISO 8601 date",
      "currentEnd": "ISO 8601 date",
      "previousStart": "ISO 8601 date",
      "previousEnd": "ISO 8601 date"
    },
    "metadata": {
      "moodDelta": 2,
      "painDelta": -1.5,
      "activityConsistency": 0.8
    }
  }
}
```

**Response fields**
| Field | Type | Notes |
|-------|------|-------|
| `summary` | string | 2–4 sentence narrative (AI-generated or fallback) |
| `trend` | string | One of: `improving`, `declining`, `stable`, `mixed` |
| `highlights.improvements` | string[] | Metrics that improved (empty if stable/declining) |
| `highlights.regressions` | string[] | Metrics that declined (empty if stable/improving) |
| `period.currentStart` | ISO 8601 | Start of last 7 days |
| `period.currentEnd` | ISO 8601 | End of last 7 days |
| `period.previousStart` | ISO 8601 | Start of previous 7 days |
| `period.previousEnd` | ISO 8601 | End of previous 7 days |
| `metadata.moodDelta` | number | Mood change (current vs previous avg) |
| `metadata.painDelta` | number | Pain change (current vs previous avg, negative = improvement) |
| `metadata.activityConsistency` | number | Ratio of active days to total days (0–1) |

**Behavior**

- **Trend classification:** Based on changes across mood, pain, and activity:
  - `improving` — 2+ metrics improved
  - `declining` — 2+ metrics declined
  - `stable` — all deltas within stable range (±0.25)
  - `mixed` — conflicting metrics
- **Insufficient data:** If user has < 2 check-ins in current period, returns fallback insight with trend `stable` and message "Not enough data yet to detect trends. Keep checking in to unlock insights."
- **Caching:** Results cached for 10 minutes per unique time window to avoid redundant AI calls. Cache invalidates automatically on new check-in.
- **AI failure:** If summary generation fails, returns deterministic fallback summary instead of error.

**Errors:** `401` not authenticated

**Examples**

**Improving trend:**
```json
{
  "trend": "improving",
  "summary": "Your mood improved this week, averaging 8.0 compared to 6.0. Activity consistency increased to 80%.",
  "highlights": { "improvements": ["mood improvement", "activity increase"], "regressions": [] }
}
```

**Declining trend:**
```json
{
  "trend": "declining",
  "summary": "Your mood declined this week to 5.0 from 7.0. Pain levels increased slightly.",
  "highlights": { "improvements": [], "regressions": ["mood decline", "pain increase"] }
}
```

**Stable trend:**
```json
{
  "trend": "stable",
  "summary": "Your recovery remains stable this week. Mood averaged 7.0, consistent with the previous period.",
  "highlights": { "improvements": [], "regressions": [] }
}
```

**Mixed trend:**
```json
{
  "trend": "mixed",
  "summary": "Your recovery shows mixed signals this week. Mood improved to 8.0 while pain increased slightly.",
  "highlights": { "improvements": ["mood improvement"], "regressions": ["pain increase"] }
}
```

---

## Profile — `/api/{version}/profile`

---

### `GET /`
> Auth required

Retrieve the current user's profile with interests and activities.

The response includes `anonymousParticipation`: the user's last anonymity choice (default `false`), to prefill the post and reply forms. It is read-only here and updated by posting or replying with `isAnonymous`.

**Query**
| Param          | Type    | Notes                                                        |
|----------------|---------|--------------------------------------------------------------|
| `includePosts` | boolean | If `true`, includes liked posts, saved posts, liked replies (newest 100 of each) |

**Response `200`**
```json
{
  "message": "Profile retrieved successfully",
  "data": {
    "id": "profile-123",
    "userId": "user-123",
    "image": "https://example.com/avatar.jpg",
    "bio": "Health recovery journey",
    "location": "San Francisco, CA",
    "timezone": "America/Los_Angeles",
    "dateOfBirth": "ISO 8601 date | null",
    "recoveryType": "string | null",
    "careProvider": "string | null",
    "healthInterests": ["mental-health", "stress-management"],
    "activityPreferences": ["meditation", "yoga"],
    "createdAt": "ISO 8601 date",
    "updatedAt": "ISO 8601 date"
  }
}
```

**Errors:** `401` not authenticated

---

### `PATCH /`
> Auth required + CSRF token

Update user profile presentation and preferences.

**Body** _(all fields optional)_
| Field | Type | Notes |
|-------|------|-------|
| `image` | string | Avatar URL |
| `bio` | string | Max 500 chars |
| `location` | string | Max 100 chars, broad region (no coordinates) |
| `timezone` | string | IANA format (e.g., `America/New_York`) or `UTC` |
| `theme` | string | `light` or `dark` |
| `language` | string | Max 10 chars |
| `dailyReminder` | boolean | |
| `communityAlerts` | boolean | |
| `profileVisibility` | string | `onlyMe` · `friends` · `public` |
| `shareNotesWithAI` | boolean | Default `false`. Check-in notes reach AI (insights, chat) only when `true` |
| `aiNotesPromptDismissed` | boolean | Default `false`. Set `true` for "no, don't remind me again". The client shows the sharing prompt while both flags are `false` |
| `dateOfBirth` | string | ISO 8601 date string |
| `recoveryType` | string | Free text — type of recovery (e.g. `addiction`, `injury`) |
| `careProvider` | string | Free text — name of provider or facility |
| `healthInterests` | string[] | Full replace — valid slugs from `GET /list/health-interests` |
| `activityPreferences` | string[] | Full replace — valid slugs from `GET /list/activities` |

**Example Request**
```json
{
  "bio": "Recovery advocate & meditation enthusiast",
  "timezone": "America/Denver",
  "healthInterests": ["mental-health", "stress-management"],
  "activityPreferences": ["walking", "mindfulness"]
}
```

**Response `200`**
```json
{
  "message": "Profile updated successfully",
  "data": { /* profile object */ }
}
```

**Errors:** `400` invalid field · `401` not authenticated or invalid CSRF

---

### `GET /list/health-interests`
> No auth required

List all available health interest slugs for the platform.

**Response `200`**
```json
{
  "message": "24 health interests available",
  "data": ["rehabilitation", "physical-therapy", "mental-health", "..."]
}
```

**Errors:** None (always returns 200)

---

### `GET /list/activities`
> No auth required

List all available activity preference slugs for the platform.

**Response `200`**
```json
{
  "message": "16 activity preferences available",
  "data": ["walking", "exercise", "mindfulness", "..."]
}
```

**Errors:** None (always returns 200)

---

## Recovery Goals — `/api/{version}/recovery-goals`

---

### `POST /`
> Auth + CSRF required

Create a new recovery goal for the current user.

**Body**
| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `title` | string | yes | Max 150 chars |
| `description` | string | no | Max 1000 chars |
| `category` | string | yes | `physical` · `mental` · `lifestyle` |
| `targetDate` | string | no | ISO 8601 date string |
| `isPrimary` | boolean | no | Default: `false` · Only one per user |

**Response `201`**
```json
{
  "message": "Goal created successfully",
  "data": {
    "id": "clh1234567890abcdef",
    "profileId": "profile-123",
    "title": "Build a consistent sleep schedule",
    "description": "Establish a regular sleep routine for better recovery",
    "category": "lifestyle",
    "isPrimary": true,
    "status": "active",
    "targetDate": "2026-07-23",
    "progress": 0,
    "milestonesCount": 0,
    "createdAt": "2026-04-08T10:00:00Z",
    "updatedAt": "2026-04-08T10:00:00Z"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `409` if `isPrimary=true` and primary goal already exists

---

### `GET /`
> Auth required

Retrieve all recovery goals for the current user with progress calculated. Optionally filter by status.

**Query Parameters**

| Param | Type | Required | Values |
|-------|------|----------|--------|
| `status` | string | No | `ACTIVE` · `PAUSED` · `COMPLETED` · `ABANDONED` |

**Response `200`**
```json
{
  "message": "Goals retrieved successfully",
  "data": [
    {
      "id": "clh1234567890abcdef",
      "profileId": "profile-123",
      "title": "Build a consistent sleep schedule",
      "description": "Establish a regular sleep routine",
      "category": "lifestyle",
      "isPrimary": true,
      "status": "active",
      "targetDate": "2026-07-23",
      "progress": 0.5,
      "milestonesCount": 4,
      "createdAt": "2026-04-08T10:00:00Z",
      "updatedAt": "2026-04-08T10:00:00Z"
    }
  ]
}
```

**Errors:** `401` not authenticated

---

### `GET /stats`
> Auth required

Retrieve aggregated statistics for all recovery goals and milestones for the current user. Supports optional filtering by date range and category.

**Query Parameters** _(all optional)_
| Param | Type | Notes |
|-------|------|-------|
| `fromDate` | string | ISO 8601 date-time (e.g., `2026-01-01T00:00:00Z`) — filter stats from this date |
| `toDate` | string | ISO 8601 date-time (e.g., `2026-12-31T23:59:59Z`) — filter stats until this date |
| `category` | string | `PHYSICAL` · `MENTAL` · `LIFESTYLE` — filter goals by category (milestones inherit via goal relation) |

**Response `200`**
```json
{
  "message": "Stats retrieved successfully",
  "data": {
    "goals": {
      "totalCreated": 12,
      "completed": 3,
      "completionRate": 0.25,
      "streak": 5,
      "active": 6,
      "paused": 2,
      "byCategory": {
        "PHYSICAL": 5,
        "MENTAL": 4,
        "LIFESTYLE": 3
      }
    },
    "milestones": {
      "totalCreated": 32,
      "completed": 8,
      "completionRate": 0.25,
      "streak": 5,
      "active": 12,
      "paused": 10
    }
  }
}
```

**Fields**
| Field | Type | Notes |
|-------|------|-------|
| `totalCreated` | number | Total goals or milestones created (unfiltered by status) |
| `completed` | number | Count of completed goals or milestones |
| `completionRate` | number | Ratio of completed to totalCreated (0.00–1.00), 0 if totalCreated is 0 |
| `streak` | number | Consecutive calendar days with ≥1 completion event (goal OR milestone combined) |
| `active` | number | Count of active/locked (non-completed, non-paused) items |
| `paused` | number | Count of paused or abandoned items |
| `byCategory` | object | _(goals only)_ Count of goals per category (PHYSICAL, MENTAL, LIFESTYLE) |

**Errors:** `401` not authenticated

---

### `GET /:goalId`
> Auth required

Retrieve a single recovery goal with all its milestones and progress.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |

**Response `200`**
```json
{
  "message": "Goal retrieved successfully",
  "data": {
    "goal": {
      "id": "clh1234567890abcdef",
      "profileId": "profile-123",
      "title": "Build a consistent sleep schedule",
      "description": "Establish a regular sleep routine",
      "category": "lifestyle",
      "isPrimary": true,
      "status": "active",
      "targetDate": "2026-07-23",
      "progress": 0.5,
      "milestonesCount": 1,
      "createdAt": "2026-04-08T10:00:00Z",
      "updatedAt": "2026-04-08T10:00:00Z"
    },
    "milestones": [
      {
        "id": "mil1234567890abcdef",
        "goalId": "clh1234567890abcdef",
        "title": "No screens 1 hour before bed",
        "description": "Reduce blue light exposure",
        "order": 1,
        "status": "active",
        "completedAt": null,
        "createdAt": "2026-04-08T10:05:00Z",
        "updatedAt": "2026-04-08T10:05:00Z"
      }
    ]
  }
}
```

**Errors:** `401` not authenticated · `404` goal not found

---

### `PATCH /:goalId`
> Auth + CSRF required · Owner only

Update a recovery goal. Cannot modify milestones on non-active goals.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |

**Body** _(all fields optional)_
| Field | Type | Notes |
|-------|------|-------|
| `title` | string | Max 150 chars |
| `description` | string | Max 1000 chars |
| `status` | string | `active` · `paused` · `abandoned` (completed is auto-managed by milestones) |
| `targetDate` | string | ISO 8601 date string, null to clear |
| `isPrimary` | boolean | Setting to `true` clears `isPrimary` from all other user goals |

**Response `200`**
```json
{
  "message": "Goal updated successfully",
  "data": {
    "id": "clh1234567890abcdef",
    "profileId": "profile-123",
    "title": "Updated title",
    "description": "Updated description",
    "category": "lifestyle",
    "isPrimary": true,
    "status": "paused",
    "targetDate": "2026-08-23",
    "progress": 0.5,
    "milestonesCount": 4,
    "createdAt": "2026-04-08T10:00:00Z",
    "updatedAt": "2026-04-08T10:15:00Z"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `404` goal not found

---

### `DELETE /:goalId`
> Auth + CSRF required · Owner only

Delete a recovery goal and all its milestones (cascading delete).

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |

**Response `200`**
```json
{
  "message": "Goal deleted successfully",
  "data": null
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` goal not found

---

### `POST /:goalId/milestones`
> Auth + CSRF required

Create milestones for a goal. First milestone is `active`, rest are `locked`. Goal must be active.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |

**Body**
| Field | Type | Required | Notes |
|-------|------|----------|-------|
| `milestones` | array | yes | 1-8 items, see structure below |
| `milestones[].title` | string | yes | Max 150 chars |
| `milestones[].description` | string | no | Max 1000 chars |
| `milestones[].order` | number | yes | Positive integer, unique per goal |

**Response `201`**
```json
{
  "message": "Milestones created successfully",
  "data": [
    {
      "id": "mil1234567890abcdef",
      "goalId": "clh1234567890abcdef",
      "title": "Establish bedtime routine",
      "description": "Set consistent sleep times",
      "order": 1,
      "status": "active",
      "completedAt": null,
      "createdAt": "2026-04-08T10:05:00Z",
      "updatedAt": "2026-04-08T10:05:00Z"
    }
  ]
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `404` goal not found · `409` goal not active or max 8 milestones exceeded

---

### `PATCH /:goalId/milestones/:milestoneId`
> Auth + CSRF required · Owner only

Update a milestone (title, description, order). Cannot modify completed milestones. Goal must be active.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |
| `milestoneId` | string | The milestone ID |

**Body** _(all fields optional)_
| Field | Type | Notes |
|-------|------|-------|
| `title` | string | Max 150 chars |
| `description` | string | Max 1000 chars, null to clear |
| `order` | number | Positive integer, must be unique per goal |

**Response `200`**
```json
{
  "message": "Milestone updated successfully",
  "data": {
    "id": "mil1234567890abcdef",
    "goalId": "clh1234567890abcdef",
    "title": "Updated title",
    "description": "Updated description",
    "order": 2,
    "status": "locked",
    "completedAt": null,
    "createdAt": "2026-04-08T10:05:00Z",
    "updatedAt": "2026-04-08T10:15:00Z"
  }
}
```

**Errors:** `400` validation · `401` not authenticated or invalid CSRF · `404` milestone not found · `409` goal not active or milestone already completed

---

### `DELETE /:goalId/milestones/:milestoneId`
> Auth + CSRF required · Owner only

Delete a milestone from a goal. Goal must be active.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |
| `milestoneId` | string | The milestone ID |

**Response `200`**
```json
{
  "message": "Milestone deleted successfully",
  "data": null
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` milestone not found · `409` goal not active

---

### `PATCH /:goalId/milestones/:milestoneId/complete`
> Auth + CSRF required

Mark a milestone as completed and automatically advance the next milestone to `active`. Last completed milestone completes the goal. Idempotent: completing an already-completed milestone succeeds without duplicate advancement.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |
| `milestoneId` | string | The milestone ID |

**Response `200`**
```json
{
  "message": "Milestone completed successfully",
  "data": null
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` milestone or goal not found · `409` goal not active or milestone is locked

---

### `PATCH /:goalId/complete`
> Auth + CSRF required

Manually mark a goal as completed. Goal must be active and all milestones must be completed.

**Path Parameters**
| Param | Type | Notes |
|-------|------|-------|
| `goalId` | string | The goal ID |

**Response `200`**
```json
{
  "message": "Goal completed successfully",
  "data": {
    "id": "clh1234567890abcdef",
    "profileId": "profile-123",
    "title": "Build a consistent sleep schedule",
    "description": "Establish a regular sleep routine",
    "category": "lifestyle",
    "isPrimary": true,
    "status": "completed",
    "targetDate": "2026-07-23",
    "progress": 1,
    "milestonesCount": 3,
    "createdAt": "2026-04-08T10:00:00Z",
    "updatedAt": "2026-04-08T10:30:00Z"
  }
}
```

**Errors:** `401` not authenticated or invalid CSRF · `404` goal not found · `409` goal not active, has no milestones, or has incomplete milestones

---

## Insight — `/api/{version}/insight`

---

### `GET /observation`
> Auth required · No CSRF needed (read-only)

Returns today's AI-phrased observation about a detected pattern in the user's recent check-ins. Cached until midnight in the user's local timezone. Returns `null` if no pattern is detected.

**Detection types (priority order)**

| Type | Trigger criteria |
|------|-----------------|
| `activity_consistency` | ≥ 3 of last 5 check-ins include at least one activity |
| `pain_improvement` | Average pain last 5 check-ins < average pain previous 5 check-ins |
| `better_days_pattern` | ≥ 3 of last 5 check-ins have moodScore ≥ 7 AND painLevel ≤ 4 |
| `mood_stability` | Mood range ≤ 2 across last 5 check-ins |
| `streak_consistency` | Current check-in streak ≥ 5 consecutive days |
| `checkin_consistency` | ≥ 10 lifetime check-ins (engagement fallback) |

**Response `200` (pattern detected)**
```json
{
  "message": "...",
  "data": {
    "title": "Something noticed",
    "type": "activity_consistency",
    "observation": "You've been moving consistently — that's a real signal.",
    "supportiveDescription": "Activities logged in most of your recent check-ins.",
    "icon": "🏃"
  }
}
```

**Response `200` (no pattern)**
```json
{ "message": "...", "data": null }
```

**Response fields**
| Field | Type | Notes |
|-------|------|-------|
| `title` | string | Always `"Something noticed"` |
| `type` | string | One of the six detection types above |
| `observation` | string | AI-phrased title, short (max 5 words Hebrew, 7 English) |
| `supportiveDescription` | string | One supporting sentence (max 15 words Hebrew, 20 English) |
| `icon` | string | Emoji representing the type |

**Behavior**
- Cached until midnight in the user's timezone (falls back to `Asia/Jerusalem` if unset or invalid)
- AI generation falls back to a static template per type if Gemini fails
- Detection metadata is server-only; only `type` is exposed in the response
- Data window: last 30 days of check-ins

**Errors:** `401` not authenticated
