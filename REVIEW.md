# REVIEW.md

What a reviewer (person or agent) must check here, and how it breaks. Keep it short. Add a line when a bug or a repeated review rejection shows one is missing.

| Area | Why it matters | How it fails |
|---|---|---|
| Migrations (`prisma/`) | Deploy migrates production by itself | A migration with `DROP` or `RENAME` is refused; a change the previous container cannot run on breaks the swap and rollback |
| Routes, schemas, response contract | The client is a separate repo and deploy | A removed or renamed field, or a new status code, with no `Client impact:` line |
| `/api/ready` | It gates the container swap | A check that stays green while DB routes fail |
| AI insight text | Client layouts assume short text | Output longer than the limits in `src/constants/aiInsight/textLimits.ts` |
| Chat integration | Separate service and version | `CHAT_API_VERSION` differs from the chat repo's `API_VERSION`; chat routes return 503 |
