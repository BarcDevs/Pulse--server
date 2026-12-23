# Corrections — Infra Facts (archive)

Superseded or incorrect entries moved here from [[corrections/infra-facts]]. Not current guidance.

---

## 10/08/2026 — DB is RDS, not Neon

Neon was fully replaced during the AWS migration — don't reference it as current infra.

*Archived 18/09/2026 — incorrect: Neon is still the local dev DB. See [[corrections/infra-facts]].*

---

## 18/09/2026 — Local dev DB is Neon only; local app never runs against RDS

Local dev (and local seed scripts like `prisma/scripts/seedCheckIns.ts`) target Neon via `DEV_DATABASE_URL` only. RDS is deployed infra, never a local target — don't offer it as a local seed/dev option, and don't leave `DATABASE_URL` (RDS) uncommented in `.env`. Supersedes the archived 10/08 "DB is RDS, not Neon" entry (see [[corrections/archive/infra-facts]]).

*Archived 20/12/2026 — superseded: local dev DB is Docker Postgres, Neon is staging only. See [[corrections/infra-facts]].*
