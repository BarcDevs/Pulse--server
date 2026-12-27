# Codex review notes (RAG plan), for the summary Bar asked for after the plan is done. Do not commit.

## Round 1: design
I’d challenge these parts of the design:

- **Eval: 60 posts and 30 queries is a useful smoke test, but too small to set a gating threshold or choose among five models.** A few posts or queries could dominate recall@5 and cross-language results. Keep those measures, but treat the first run as exploratory and test the chosen model and threshold on a larger held-out set.
- **Make the comparison include the full recommendation pipeline, not just retrieval.** Today, candidates are keyword-retrieved, gated, scored, and diversified. The proposed vector candidates will also pass through those steps; evaluate the actual top-five output.
- **The proposed query differs from the decision record.** The current flow derives `keyIssueTags` and activity names from check-in state. The design specifies check-in notes plus activity names. Decide whether notes are included, and ensure that query text follows the intended data handling.
- **“Keep if conditionMatch > 0 OR similarity >= threshold” is not a clean semantic gate.** The existing gate already uses Jaccard similarity against key issue tags. If the new embedding score replaces that signal, specify which score drives gating and scoring; otherwise lexical overlap can silently remain a separate gate.
- **“Similarity takes the semantic weight; Jaccard fallback without embedding” leaves scoring ambiguous.** A failed query embedding could change rankings based on a different score scale. Define how scores are calibrated and whether fallback applies per request or per post.
- **A no-index scan may be fine now, but use a measured cutoff.** Sweeper growth and per-request cosine scans share the existing RDS instance. Set a corpus or latency trigger for adding an index before volume makes retrieval expensive.
- **The sweeper needs an explicit operational contract.** The existing worker polls and drains check-in jobs; it does not sweep posts. Define where the periodic work runs, how it claims batches across instances, and how failures/retries and model changes are handled.
- **Content hash and model fields are sensible, but define model migration behavior.** A single row per post means switching models overwrites vectors; verify deployment/backfill ordering and query compatibility during a rollout.
- **The Bedrock model list and EU profile need a concrete compatibility check.** The decision record leaves Hebrew quality and embedding price unresolved; evaluate model availability, dimensions, and cost before choosing the stored vector shape.
- **“Risky-post filter” is described as deterministic, but current filtering is a negative-mood check using English text and English tag labels.** Verify its language coverage and ensure all vector candidates pass through it before fallback or ranking.
- **RAG_ENABLED and Bedrock failure fallback are good, but timeout semantics need care.** `generateRecommendations` runs inside the check-in job; a hung embedding call can delay the job despite a short timeout unless cancellation and failure handling are bounded.
- **Docker image changes are a deployment concern, not just local setup.** Check all environments that run Prisma migrations and tests against Postgres, and ensure the extension is installed/enabled in RDS before deploying vector SQL.

The design aligns with the recorded decision to add vector retrieval alongside keywords and keep Node as the only Bedrock caller. The main unresolved issue is the mismatch between the recorded plan—embedding `keyIssueTags` and replacing Jaccard in scoring—and this proposal’s notes-based query, candidate union, and threshold gate.

## Round 2: after answers
- The calibration/held-out split needs a defined rule for preventing leakage between near-duplicate queries or posts.
- A threshold calibrated on ~60 held-out queries may be too noisy to justify a production cutoff; specify uncertainty bounds and what result would block rollout.
- When embedding succeeds, posts without vectors receive semantic score 0 but can still pass via `conditionMatch`; define how that affects ranking against embedded posts.
- “Whole request uses today’s code” on query-embedding failure needs a clear fallback for partial pipeline failures and observability so fallback rates are visible.
- The sweeper’s retry-on-next-tick policy still needs an operational bound: stale backlog handling and alerting if repeated failures persist.
- The HNSW trigger needs a measurement definition (workload, dataset size, and latency window) so p95 > 50 ms is actionable.

## Risk flag
- The design fixes inference to Bedrock, but GPT-6.1-Sol and Gemini 3.1 Flash-Lite are not Bedrock model IDs. Name the runtime and update the platform constraint, or use Bedrock candidates.
- The 100 crisis examples are too few to support a 90% recall pass bar: one miss changes recall by a percentage point, and the threshold gives no confidence bound. Define the acceptance method and a larger independent test set.
- Synthetic held-out data may repeat the same blind spots as the keyword evaluation. Include independently sourced, privacy-reviewed Hebrew crisis examples and report results by language.
- “Flag is not used” when no model passes conflicts with the safety requirement for low-mood users. Specify whether phrase filtering remains, and what happens to unclassified posts in that fallback.
- Define “edited-since-classification” against the exact fields classified (title/body), with a hash computed consistently at write and read time; `updatedAt` alone can invalidate posts for unrelated edits.
- Specify how the sweep handles overlapping runs, per-item timeouts, and exhausted retries. Five failed attempts plus an alert can leave posts unclassified indefinitely.
- State where post text is sent, under what retention/region controls, and whether it may be used for model training; these are user-generated crisis disclosures.