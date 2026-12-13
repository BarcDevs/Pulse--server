# Core Rules (Apply Everywhere)

**Base clean-code rules:** every rule in `CLEAN_CODE.md` in the repo root is binding here (SOLID, DRY, error handling and fail fast, KISS and YAGNI, early return and nesting, one level of abstraction per function, command-query separation, immutability, Law of Demeter). Read it before writing code. This file only adds the stack-specific parts.

Error handling stack detail (error factory, error classes, handler location): `workflow/04-adding-error-handling.md`.

## Principles
- SOLID principles - base rules in `CLEAN_CODE.md` in the repo root (section SOLID), Pulse server specifics in the section below
- Industry standards — Clean, readable, maintainable code
- DRY - base rules in `CLEAN_CODE.md` in the repo root (section DRY), Pulse server specifics in the section below
- One concern per file
- Always provide informative names for files, functions, and variables
- For every function you want to create, check it doesn't already exist
- Never use string literals as object keys — define typed constants and use computed property names `[CONST.Key]: value`
- Avoid using re-export files
- Avoid changes in other projects: different projects are read only
- When building tests, cover both happy paths and edge cases; ensure they are comprehensive and meaningful

## SOLID (extends CLEAN_CODE.md)
The base rules are in `CLEAN_CODE.md` in the repo root (section SOLID) and are binding; read them. Below are only the Pulse server specifics: where each rule lands in this codebase, extra red flags and examples.

### S - Single Responsibility
- **How:** `src/routes/` map URLs to controllers; `src/controllers/` parse the request, call a service and shape the response with `HttpStatusCodes`; `src/services/` hold business rules; `src/models/` do data access through Prisma only. Controller -> service -> model -> Prisma, never skip a layer. Middleware is one concern each (auth, CSRF, validation, rate limit, error handling).
- **Red flags:** a controller over ~80 lines, a service importing `express`, Prisma calls in a controller, `req`/`res` in a service, a Prisma schema change forcing edits in a controller.
- **Example:** a check-in controller parses the body and returns `HttpStatusCodes.CREATED`; the check-in service decides whether to queue AI work; the check-in model writes the row.

### O - Open/Closed
- **How:** typed registry maps for AI provider, notification channel, insight type and export format, keyed per the typed-constant rule (`[ProviderKey.OpenAI]: ...`). Cross-cutting behavior goes into the Express middleware pipeline.
- **Example:** `src/services/aiProviders/ProviderFactory.ts` still selects providers with a `switch` on string literals. Do not copy that: the next provider change turns it into a typed registry map, and new code uses a map from the start.

### L - Liskov Substitution
- **How:** in TypeScript, if `B extends A`, every place that takes `A` must work with `B`.
- **Red flags:** `instanceof` or provider-name checks in the consumer.
- **Example:** `OpenAIProvider`, `AnthropicProvider` and `GoogleAIProvider` all return `GenerateContentOutput` from `generateContent`, so callers of `createProvider()` (e.g. `src/services/feedback/aiRenderer.ts`) never check which one they got.

### I - Interface Segregation
- **How:** role types such as `UserReader` and `UserWriter`; DTOs such as `CreateUserInput` and `UserPublic` built with `Pick`/`Omit`, never one Prisma entity type reused for input, storage and output.
- **Example:** a service that only sends a password-reset email takes `{ sendEmail }`, not the whole mail module.

### D - Dependency Inversion
- **Banned imports:** a service or controller NEVER imports `nodemailer`, `amqplib`, a payment, push or AI vendor SDK, or any other vendor package directly, and never calls a vendor HTTP API with raw `fetch`.
- **Abstraction:** a `type` (per the TypeScript conventions below), or an `abstract class` when implementations share state, like `AIProvider` holding `apiKey`.
- **Adapters:** one per vendor, in `src/lib/` or `src/services/<area>Providers/`. Today those are `src/lib/queue/` for `amqplib` and `src/utils/emailSender.ts` for `nodemailer`; keep it that way. `new PrismaClient()` lives only in `src/utils/prismaClient.ts`.
- **Injection:** through the parameters of an arrow-function factory (`createXService(deps)`), or a constructor where the code already uses classes. Existing code that calls `createProvider()` inside a function is tolerated; new code takes the dependency as a parameter so tests pass a fake.
- **Composition root:** a factory or the app bootstrap, `src/app.ts`, reading config there from the config module, never `process.env` inside logic.
- **Existing example:** `src/services/aiProviders/AIProvider.ts` (the abstraction) + `ProviderFactory.ts` (the only place a concrete provider is constructed). Callers use `createProvider()` and see only `AIProvider`; the providers themselves are the only files that talk to the vendor APIs. Copy this shape for any new external dependency (mail, push, payments, storage), but not the factory's string `switch` (see O).
- **Red flags:** `import nodemailer from 'nodemailer'` or `import amqp from 'amqplib'` in a service or controller, `new PrismaClient()` outside `src/utils/prismaClient.ts`, a `fetch` to a vendor API outside its provider adapter, a test that must `jest.mock` a vendor package to run.

## DRY (extends CLEAN_CODE.md)
The base rules are in `CLEAN_CODE.md` in the repo root (section DRY) and are binding; read them. Below are only the Pulse server specifics: where shared knowledge lives in this codebase, extra red flags and examples.

- **How:** constants go in `src/constants/` (one module per area or folder per feature, e.g. `httpStatusCodes.ts`, `time.ts`, `errorCodes.ts`, `aiInsight/`); request validation is one zod schema per input in `src/schemas/<area>/`, and its type comes from `z.infer` (e.g. `AcceptTermsType` in `src/schemas/auth/acceptTermsSchema.ts`); user-facing texts go in `src/locales/`; AI text limits come only from `TEXT_LIMITS` (`src/constants/aiInsight/textLimits.ts`). The client is a separate repo with its own schemas in `src/validations/`: never import across repos; when an API field or rule changes, update the server schema and tell the client session (see `server-change-summary`).
- **Red flags:** a raw status number or a duration in milliseconds written inline; an error code string typed in a controller instead of taken from `errorCodes.ts`; a hand-written type that mirrors a zod schema or a Prisma model; the same Prisma `select`/`where` shape in several models; an AI length limit hardcoded in a prompt.
- **Example:** controllers return `HttpStatusCodes.CREATED` from `src/constants/httpStatusCodes.ts`, never `201`, so a status change or audit is one file.

## Code Style
- Never use array index as key — use the current element as an index
- Text: in ALL user-facing code (API/error messages, emails, validation messages, config) never use em/en dashes (`—` `–`) or typographic quotes/apostrophes (`“ ” ‘ ’ „`, Hebrew `״` `׳`). Use only keyboard characters: the simple hyphen `-`, plain `'` and `"`. Also applies to classnames and config keys. Only docs (README, `docs/`, markdown) may use them
- Time values: Always use `src/constants/time.ts` (minuteInMs, hourInMs, etc.) instead of hardcoding milliseconds
- HTTP status codes: Always use `HttpStatusCodes` from `@src/constants/httpStatusCodes.ts` — never raw numbers like `200`, `404`, `500`
- Text blocks: Don't break unless really long (120-150 chars OK)
- Condition operators at the end of a line if line-breaking
- Use unified imports for modules that have many imports
- Don't break single imports to multiple lines unless very long (50+ chars); if too long, break before the `from` keyword
- String blocks with `'` in them, use backticks to avoid escaping
- Avoid redundant braces or parentheses
- Avoid redundant line breaking — break only when it improves readability or meets the line length threshold; don't make line-breaking too strict
- Avoid unnecessary `| null`, `| undefined` types for optional types unless explicitly required

## Reading Files
- Whenever reading files to understand and identify patterns that may be needed in the future, document them in corresponding context to avoid repeating it afterwards

## TypeScript Conventions
- 4-space indentation
- Arrow functions always — never `function` declarations
- Prefer `type` over `interface` (use `interface` only for declaration merging / extending Express types)
- File naming: PascalCase for classes & types, camelCase for everything else
- Folder naming: camelCase

## Code Formatting
- Break long lines and function parameters onto multiple lines
- Generic utility types (`Pick`, `Omit` etc.) with 3+ keys → each key on its own line
- 2+ elements in an array → each on its own line

## If Statements
- 2+ conditions → one condition per line
- No condition and action in same line
- Ternary conditions with long or complex expressions → break to multiple lines
- Avoid single statement followed by return — inline: `if (x) return fn()` not `if (x) { fn(); return }`

## Objects and Functions
- Inline objects with 3+ properties, or 2+ in long lines → always break to new lines, never inline
- 2+ chained accessor calls → break after root object
- Nested objects always on a new line — never inline inside a parent object or array
- Objects with 2+ properties → each property on its own line
- 2+ function parameters → each on its own line
- Closing `)` of a multi-line callback stays inline with the next chained method: `.map(...).find(Boolean)` not `.map(...)\n.find(Boolean)`

## Logging
- Never commit `console.log`; use `console.info`, `console.warn`, or `console.error` for intentional output
- `console.log` is for temporary debugging only; remove it before committing

## Clean Code
- Delete unused code — never comment it out
- No backwards-compatibility shims for removed code
- No hardcoded values — use constants or config
- Always provide complete, production-ready code
- Don't use redundant braces or parentheses
