# Project Structure

```
config/          # node-config env-mapped runtime config (see config/CLAUDE.md)
prisma/          # Prisma schema & migrations
src/
├── app.ts
├── __tests__/   # Jest tests (see src/__tests__/CLAUDE.md)
├── config/      # Plain-TS app constants (brandConfig, checkInConfig) — distinct from top-level config/
├── constants/
├── controllers/ # HTTP handlers (see src/controllers/CLAUDE.md)
├── errors/      # Custom errors & factories (see src/errors/CLAUDE.md)
├── interfaces/
├── lib/         # Domain-specific modules (e.g. aiInsight/)
├── locales/     # i18n message bundles (en.json, he.json) + getMessages()
├── middlewares/ # Express middleware (see src/middlewares/CLAUDE.md)
├── models/      # Data access layer (see src/models/CLAUDE.md)
├── responses/
├── cli/         # One-off command line tools, compiled into the image (run with node over SSM)
├── routes/      # Route definitions (see src/routes/CLAUDE.md)
├── schemas/     # Zod validation (see src/schemas/CLAUDE.md)
├── services/    # Business logic (see src/services/CLAUDE.md)
├── types/       # TypeScript types (see src/types/CLAUDE.md)
└── utils/
```