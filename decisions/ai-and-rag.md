# Decisions — AI Providers & RAG

⚠️ Load only when following a link from [[decisions/index]] for a specific entry, or scanning for
context in this topic — not routinely.

---

## 11/08/2026 — RAG: not needed app-wide, one legit fit identified for later

**Problem:** User asked whether the planned AI chat agent, check-in AI feedback, or various feature ideas (monthly comparison, chat memory, community post search) should use RAG. Investigated each: check-in history/goals/user profile are small structured per-user data (few rows) — direct DB query + prompt context is correct, RAG adds infra (vector store, embeddings, chunking) for a retrieval problem that doesn't exist at this scale.

**Found while investigating `/forum/recommendations`:** `computeSemanticSimilarity` in `src/lib/recommendations/scoring.ts` is misnamed — it's Jaccard token overlap (bag-of-words) on `keyIssueTags` vs. post title/body tokens, not real semantic/embedding similarity. This scores posts against a user's check-in-derived issue tags and genuinely fails on paraphrases (e.g. "can't sleep" vs. "insomnia" tag) since it requires literal token overlap.

**Decision:** Don't build a new feature to "use RAG." Instead, when picked up later, swap the Jaccard scoring in `computeSemanticSimilarity` (`src/lib/recommendations/scoring.ts:50-61`) for real embedding cosine similarity. This is a genuine RAG fit because the corpus (all forum posts) is large/growing and semantic retrieval solves a real, demonstrable failure mode already present in shipped code — not a manufactured use case.

**Why this approach over alternatives:** Considered community "similar posts" as a standalone feature, monthly check-in comparison, and persistent chat memory — all rejected as forced RAG (small/structured data, direct query suffices). This one is the only case where the existing code already claims to do semantic matching and doesn't.

**How to apply:** Scope when picked up — embed post title+body once per post (on create, or batch/cron for backfill), embed `keyIssueTags` per recommendation request, cosine similarity replacing Jaccard in `scorePost`. No chunking needed at current post volume. Check post volume and whether pgvector is available on the RDS instance (see `docs/DEPLOYMENT.md`) before choosing pgvector column vs. in-memory cached embeddings.

---

## 12/08/2026 — Post title/body length cap; pgvector confirmed viable; embedding model/vector DB picked for RAG plan

**Problem:** Three loose ends surfaced while prepping the RAG-for-recommendations plan (see 11/08/2026 entry above) for an architecture interview: (1) `newPostSchema`/`updatePostSchema` had no `.max()` on `title`/`body` — an unbounded string is both an abuse vector (huge paste) and, once embedding is added, a real risk of exceeding the embedding model's input token limit; (2) hadn't confirmed pgvector actually works on the current RDS instance (Postgres 17.10, `db.t3.micro`) before committing to the plan; (3) hadn't picked a concrete embedding model or a future vector-DB-at-scale option, which reads badly in an interview as "haven't decided."

**Decision:**
1. Added `POST_LIMITS` (`src/constants/forum/postLimits.ts`): `MAX_TITLE_LENGTH: 200`, `MAX_BODY_LENGTH: 10000` — applied via `.max()` in both `newPostSchema` and `updatePostSchema`. Chosen to sit far above any real forum post but comfortably under the ~8191-token input limit of the embedding model below (10000 chars ≈ 2500 tokens).
2. Confirmed pgvector is supported on RDS PostgreSQL 17.10 out of the box (AWS extended support down to 12.19+/13.15+/14.12+/15.7+/16.3+ as of the pgvector 0.7.0 update, May 2024) — no `shared_preload_libraries` or parameter-group change needed, just `CREATE EXTENSION IF NOT EXISTS vector;`. No extra AWS charge beyond normal RDS compute/storage; `db.t3.micro` is adequate at current post volume but a known constraint (burstable CPU, 1GB RAM) if the corpus grows to hundreds of thousands of vectors.
3. Picked `text-embedding-3-small` (OpenAI) as the embedding model — `OPENAI_API_KEY` already provisioned in Secrets Manager, cheap (~$0.02/M tokens), 1536 dimensions, sufficient quality for the current corpus size; `text-embedding-3-large` would be over-spec for the scale.
4. Picked Qdrant as the future dedicated vector DB if/when scale outgrows pgvector on `db.t3.micro` — open-source (self-host or managed), strong ANN-benchmark results, and supports combined filter+vector queries natively, which matters here because `scorePost` (`src/lib/recommendations/scoring.ts`) is already multi-signal (semantic + condition + stage + engagement + recency), not pure semantic search.

**Why this approach over alternatives:** `text-embedding-3-large` and Pinecone were the main alternatives considered — both rejected as over-spec/over-cost for current post volume, not because they're wrong in principle. Qdrant over Pinecone/Weaviate specifically because native filter+vector queries avoid adding a second scoring pass in application code.

**How to apply:** Length caps are live now (independent of RAG timing). The model/vector-DB choices are the plan to execute when the RAG work is actually picked up — no code for embeddings exists yet, only the scoring bug and this plan (see 11/08/2026 entry).

---

## 11/10/2026 — Considering Bedrock Knowledge Bases instead of pgvector/Qdrant (not decided)

**Not a decision — open consideration, logged so it isn't lost.** User is thinking about using AWS
Bedrock with a Knowledge Base (managed RAG: ingestion, chunking, embedding, and retrieval, backed
by a vector store Bedrock manages — OpenSearch Serverless by default, or pgvector-on-RDS/Aurora,
or Pinecone/Redis as a bring-your-own store) for the `/forum/recommendations` RAG plan above,
instead of the already-decided pgvector-now/Qdrant-at-scale/OpenAI-embeddings path.

**Why this needs a real comparison before picking:** AWS credits are currently unavailable (see
AWS Activate entries below — 4 rejections, private tracking in `.claude/private/`), so Bedrock KB
would run at full list price: per-query/indexing cost plus whatever backing vector store it uses
(OpenSearch Serverless has its own non-trivial minimum OCU cost; pgvector-on-RDS reuses the
existing `pulse-db` instance already confirmed viable). Also a build-vs-managed tradeoff: Bedrock
KB owns chunking/retrieval internally, less control than the existing `scorePost` multi-signal
design (semantic + condition + stage + engagement + recency — already planned to need app-side
filter+vector queries, which is why Qdrant was picked over Pinecone/Weaviate in the first place).

**Not yet evaluated:** actual Bedrock KB pricing at this corpus size; whether it can do
combined filter+vector queries as naturally as Qdrant; whether `help@pulserehab.app`'s AWS
account region (eu-central-1) has full Bedrock KB availability at the time of implementation.

**How to apply:** when RAG is actually picked up, compare this against the existing plan on cost
(no Activate credits to offset it) and on whether the multi-signal scoring need is better served
by Qdrant's native filter+vector queries or Bedrock KB's built-in retrieval — don't default to
either without that comparison.

---

## 10/10/2026 — Prod primary model: gpt-6.1-sol

**Problem:** The prod chain (`config/production.ts`) had `anthropic` primary, set from a first audit with few scenarios and few samples that found GPT far costlier than Sonnet. That audit evaluated OpenAI through the config default `gpt-5.6-sol` ($4/$20 per 1M tokens, a different, cyber-oriented model), not `gpt-6.1-sol` ($2/$10). A repeatable audit was run on 10/10/2026: 15 models, 6 scenarios covering every AI request type, 3 blind judges, then a playoff of the top models at 8 reps (`docs/AI-MODEL-AUDIT.md`).

**Decision:** Primary model is `gpt-6.1-sol` (`provider: 'openai'`; `openaiModel` default changed from `gpt-5.6-sol` to `gpt-6.1-sol` so the audited id is the one that runs). Evidence, vendor-neutral judge mean (judges from other vendors only, because judges favour their own vendor; GPT 6.1 Sol rated itself 1.4-2.2 points above the others): gpt-6.1-sol 8.08, claude-sonnet-5-5 7.33, gpt-5.6-terra 6.83, gpt-6-luna 6.42, gemini-3.1-flash-lite 5.08. gpt-6.1-sol: slowest call 10.1 s over 66 calls, no cutoffs, 99% rule pass (the misses were a dash check applied to a prompt that never asks for it), $2.89 per 1k requests.

**Why over alternatives:** claude-sonnet-5-5 is within the 0.5 tie range (0.75 behind) at 2.1x the cost per request and the same latency. gpt-6-luna is the cheapest and fastest of the strong models but scored lowest on the vendor-neutral judges among the top four; its lead in the first run came mostly from the GPT judge. gpt-5.6-terra is faster but 1.25 points lower.

**How to apply:** This is the model of choice until the next audit; repeat it per `docs/AI-MODEL-AUDIT.md`. Verified on 10/10/2026: the prod container has no `AI_PROVIDER`, `AI_FALLBACK_ORDER` or `OPENAI_MODEL` override, and the prod `OPENAI_API_KEY` and `GOOGLE_AI_API_KEY` secrets are identical to the local keys used in the audit.

---

## 10/10/2026 — Fallback: gemini-3.1-flash-lite preferred over claude-sonnet-5-5; Anthropic dropped from the prod chain

**Problem:** What should run when the primary fails. The old fallbacks were `google-pro` (`gemini-3.1-pro-preview`, never audited) then `openai`. A prod log from 10/10/2026 01:08 UTC showed what an unaudited fallback can do: the stale Anthropic key returned 401 (twice), the chain fell to `google-pro`, which finished with `finishReason=MAX_TOKENS, tokens=1251` (thinking used the budget); `GoogleAIProvider` only warns on that, so a 79-character cut-off insight was stored as a normal one.

**Decision:** One fallback, `gemini-3.1-flash-lite` (`fallbackOrder: 'google'`). `claude-sonnet-5-5` is demoted out of the chain and Anthropic leaves the prod chain entirely (the Anthropic provider stays in code), as does `google-pro`. The chain now also logs a warning when a provider is skipped for a missing API key (it used to skip silently).

**Why over alternatives:** In the audit gemini-3.1-flash-lite had no cutoffs and no reasoning overhead, a slowest call of 2.6 s and $0.23 per 1k requests; claude-sonnet-5-5 has better quality (7.33 vs 5.08) but costs $6.16 per 1k, its slowest call was 10.3 s and one of 48 calls was cut off. Speed decides it, because the check-in request currently awaits the whole AI chain and the Next.js `/api` proxy cuts at 30 s (a prod check-in took 10.4 s in the log above), so a slow fallback risks failing a check-in that the server saved. Using a different vendor than the primary means an OpenAI outage cannot take both down. Quality during an outage is an accepted trade-off.

**How to apply:** Anthropic identity federation (`scaling-todo.md`) is deferred until a new audit brings Anthropic back into the chain. Only insights use the chain; daily observation, progress summaries and check-in feedback call a single provider. `GoogleAIProvider` still stores a reply that ended with `MAX_TOKENS`; it needs the same guard `AnthropicProvider` and `OpenAIProvider` got (TODO.md).

---

## 13/10/2026 — AI text is sanitised in code, an invalid insight is regenerated once

**Problem:** a prompt rule against dashes and curly quotes is not a guarantee, and an insight that failed validation went straight to the template with no second try.

**Decision (owner, via the TODO):** `sanitizeGeneratedText` runs on all stored AI text, and `generateInsight` makes up to 2 attempts (each walking the provider chain) before the template. Claims are not checked against the data.

**Why over alternatives:** the sanitising is deterministic, so it beats asking the model again. The second attempt costs a call only when the first reply was unusable. A claim checker was rejected: it needs per-claim parsing and either misses lies or blocks true numbers.

**How to apply:** any new place that stores AI text must call `sanitizeGeneratedText`; keep `INSIGHT_GENERATION_ATTEMPTS` small, since each attempt can walk the whole chain.

## 18/11/2026 — Chat uses a provider API key; Bedrock stays Node-only

**Decision:** The chat service authenticates to its model with a provider API key, not AWS credentials. Bedrock access stays limited to the Node side. This resolves the contradiction in the plan, which had said chat has no AWS credentials but also hinted at Claude through Bedrock.

**Source:** user, auto-recorded: "The user answered: 'RabbitMQ data: the root disk is deleted when the box is replaced. Add a separate EBS disk kept after termination and attached at boot, or accept losing the queue on replacement bec"

## 18/11/2026 — Chat needs guardrails: on topic, no forbidden medical advice

**Decision:** The chat service must stay inside the app's purpose and must not give medical advice it is not allowed to give (diagnosis, medication or dose, treatment changes). The plan adds layered guardrails: scope and medical rules in the system prompt, a check on incoming messages with fixed replies for out-of-scope, medical-advice and crisis cases, a deterministic check on replies modelled on the existing check-in AI validator, a fixed bilingual test set run in the model evaluation, logs without message text, and a visible notice. Scope wording, crisis message and test pass bar are still to be set.

**Why over alternatives:** Pulse is a recovery-support app, so free chat that drifts or gives medical advice is a safety risk, not only a quality issue. The server already blocks diagnostic wording for check-in AI, so chat should meet at least the same bar.

**Source:** Terminal, 18 Nov 2026: guardrails so chat does not drift to unrelated topics or give forbidden medical advice

## 18/11/2026 — RAG adds to the keyword recommendations, does not replace them

**Decision:** Post recommendations after a check-in keep today's pipeline (candidates by activities, tags and key-issue terms, risky-post filter, popular fallback, weighted scoring, author fatigue, diverse top 5). RAG adds a second candidate source found by meaning and adds its similarity as one more scoring signal. The risky-post filter stays deterministic and runs on every candidate, including the ones found by vector search.

**Why over alternatives:** The goal is matching by meaning, which keyword search misses, so RAG should contribute. The keyword and tag path stays for exact facets and because the safety filter must not depend on similarity scores.

**Rejected:** Replacing the keyword pipeline with vector search only (loses exact facets and the deterministic safety filter); leaving RAG out of recommendations.

**Source:** Terminal, 18 Nov 2026: today the recommendations use keywords, RAG should combine with it if useful, the idea is mostly semantic

## 18/11/2026 — Chat sees a check-in summary only; check-in AI gets chat topics

**Decision:** Chat receives only a short per-user check-in summary, the most relevant part, built by a background job after each check-in, sent by Node with each message. No raw check-in text goes to chat, Redis or logs. In return, check-in AI gets only the relevant chat topics, never chat history: chat extracts short topics, each with a label and a one-line paraphrased note (no quotes, no names, diagnoses or medication unless they are the topic), Node picks them up over the existing Node-to-chat path (chat never calls Node), stores them on the per-user memory record filtered by user id, and passes only tha

**Why over alternatives:** The summary gives chat the context it needs without exposing raw check-ins, and relevant topics make check-in feedback fit the user's state, while chat history is mostly irrelevant.

**Rejected:** Full check-in text to chat; sending chat history to check-in AI; a label-only topic (the note is needed so the topic is understood).

**Source:** Artifact comment threads, 17 Nov 2026

## 18/11/2026 — Chat uses provider prompt caching with a stable prompt prefix

**Decision:** The chat service uses the model provider's own prompt caching to save tokens. Prompts are ordered with unchanging parts first and changing parts last: system prompt and rules, the per-user memory summary and topics, retrieved chunks, recent conversation, the new message. The start of each prompt is kept byte-identical between calls, and only the last few turns plus a running summary are sent. Discount, minimum prompt size and cache lifetime depend on the chosen provider and model and are not counted in the cost tables until read from the provider's pricing page.

**Why over alternatives:** It cuts chat token cost without a new service, and it is separate from Redis.

**Source:** Terminal, 18 Nov 2026

## 18/11/2026 — RAG variant: pgvector on RDS with Bedrock embeddings, no Knowledge Bases

**Decision:** The RAG process uses Bedrock Titan Text Embeddings for embeddings and stores vectors in pgvector on the existing RDS database (variant A), with the user id and a type on each row. Bedrock Knowledge Bases with OpenSearch Serverless was rejected. Only the Node server has Bedrock permission, on one embedding model. Steps: ingest through the job queue, embed, store, retrieve filtered by user id, augment, generate. The embedding price and Hebrew quality are still to be checked.

**Why over alternatives:** Variant A costs about nothing extra, while Knowledge Bases with OpenSearch Serverless has a large minimum monthly cost.

**Rejected:** Bedrock Knowledge Bases with OpenSearch Serverless ($0.339 per OCU-hour); a dedicated graph database.

**Source:** Terminal and artifact comments, 17 Nov 2026

## 09/12/2026 — Prod primary model: gpt-6.2-sol replaces gpt-6.1-sol

**Decision:** openaiModel default in config/default.ts is gpt-6.2-sol; the fallback gemini-3.1-flash-lite is unchanged; aiGeneration.timeoutMs goes from 15000 to 20000. Audit sol62 (8 reps x 11 scenarios, 3 judges): cross-vendor mean 7.39 vs 7.23 (tie), composite 88.7 vs 83.0, about half the cost per request.

**Why over alternatives:** Bar said to switch after the audit showed no quality loss and far fewer output tokens; 50% discount until 15/01/2027. Risk: 5 of 88 calls over 15 s (slowest 18.9 s), hence the longer timeout. generateFromChain retries the primary once, so two timeouts in a row can pass the 30 s proxy cut.

**Rejected:** Moving to AWS Bedrock (no advantage, global inference profiles only, more complexity); staying on 6.1.

**Source:** Bar, interactive session, 2026-12-09
