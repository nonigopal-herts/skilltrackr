# ST-002-04 — RAG Assistant REST API

## 1. Purpose and scope

Connect the verified ST-002-01 evidence retrieval, ST-002-02 bounded context and
citation validation, and ST-002-03 local quantised LLM into a real read-only
educational API. The synthetic module catalogue remains the sole data source.
No new database migration, paid API, cloud deployment or frontend change.

## 2. Files and architecture

- `backend/src/services/ragAssistant.ts`: dependency-injected orchestration;
  validate question/scope, embed, retrieve six candidate chunks, select up to four
  relevant passages, optionally generate, validate and release an answer.
- `backend/src/routes/ragAssistant.ts`: Express endpoint, safe error mapping,
  no-store response header and explicit overload handling.
- `backend/src/server.ts`: mount the new router without changing existing routes.
- `backend/tests/rag_assistant.test.cjs`: six unit tests using mocked dependencies.
- `backend/scripts/test_rag_api.sh` and `verify_rag_api.py`: actual PostgreSQL,
  local embedding service, local LLM and HTTP integration, including outage.

## 3. API contract

POST /api/rag/ask with JSON:
```json
{"question":"How can I find relevant passages and ground answers in cited evidence?","moduleId":null}
```
The question is trimmed and bounded to 300 characters. An optional module UUID
restricts retrieval. A successful answer contains request_id, status=answered,
claims with citation_id and quote, cited evidence metadata and excerpt,
human_review_required=true, validation=citation_identity_and_quote_only, and
diagnostics (counts, model alias, retrieval/generation/total milliseconds and
token usage if available). Scores are retrieval relevance, not probabilities.

An insufficient_evidence response returns HTTP 200 and reason no_candidates,
no_relevant_context or model_abstained, empty claims/citations and diagnostics.
No context means no model invocation. Unknown module UUIDs yield no_candidates.
Errors have an error object with code and message. 400 invalid input; 422
embedding input refused; 429 RAG_BUSY with Retry-After; 502 invalid evidence/model
output; 503 dependency unavailable; 504 generation timeout; 500 unexpected failure.
No unvalidated draft is released.

## 4. Apply and verify locally

1. Run `bash ST-002-04-local.sh` at the repository root. It checks the expected
   parent and branch and refuses tracked/staged changes; applies only the patch.
2. Run `bash backend/scripts/test_rag_api.sh`. Requires prior ST-001/ST-002
   dependencies and model assets; ports 4000, 8002 and 8010 must be free.
   The script runs six unit tests, ensures the database is healthy, starts
   temporary native services, waits for health, exercises actual generated
   answers and abstention, stops only its own LLM and verifies explicit
   unavailability. It leaves the database and existing data intact.
3. Optional narrower command:
   `(cd backend && node -r ts-node/register/transpile-only --test tests/rag_assistant.test.cjs)`.
   This verifies orchestration independently of model or DB availability.
4. `git diff --check` checks tracked changes for whitespace errors.

## 5. Security, reliability and limitations

- Bound SQL with validated UUID and unit-norm vector; existing SQL restricts
  retrieval to current published synthetic/mock sources. A second scope check
  in context assembly refuses inconsistent rows.
- Request-scoped UUID, minimal diagnostics, no raw prompts or drafts in API
  responses, no query logging by the new route, no DB writes by the RAG request.
- Loopback local model and embedding endpoints; no paid model inference.
- Single-flight guard rejects concurrent valid requests; finally releases guard
  on every outcome. It is process-local, not a production rate limiter.
- Local model availability and timeout errors fail explicitly; no silently
  substituted keyword-only/generated answer. Cache-Control no-store.
- Structural citation checks establish source identity and quotation presence,
  not semantic entailment. Heuristic relevance is uncalibrated; academic
  correctness and educational usefulness need human review and evaluation.
- No production authentication, distributed concurrency control, persistence
  of analytics, formal privacy/security audit or real Canvas student data.
  Only a private local synthetic-data demonstration is intended. An HTTP
  client disconnect does not cancel in-progress inference.

## 6. Verification

Author-side: six service unit tests passed against the retrieved parent source
using Node 24 native TypeScript stripping with a temporary extension-resolution
hook. Shell syntax, Python syntax and patch whitespace checks passed.
Actual Codespace/Express/PostgreSQL/MiniLM/llama.cpp integration: pending user
verification; do not represent as passed until test output confirms it.

## 7. Git workflow and rollback

After actual test success, append observed results to this README, then:
```bash
git add backend/src/server.ts backend/src/routes/ragAssistant.ts backend/src/services/ragAssistant.ts backend/tests/rag_assistant.test.cjs backend/scripts/test_rag_api.sh backend/scripts/verify_rag_api.py docs/commits/ST-002-04/README.md
git diff --cached --check && git diff --cached --stat
git commit -m "feat(ST-002-04): expose validated educational RAG assistant API"
git push
git log -1 --oneline
```
Keep local installer scripts untracked. Before committing, inspect changes;
to reverse a published isolated commit use `git revert <commit-sha>` and verify
before pushing. Do not reset or delete prior work. No schema rollback is needed.

## 8. Technical learning and interview questions

- Why separate retrieval, generation and validation? Independent testing,
  clear failure boundaries and preventing unvalidated model responses from
  reaching the user.
- Why combine lexical and semantic retrieval? Exact educational terminology and
  related concepts complement one another; RRF combines ranks, not unlike
  numerical scoring scales.
- Does a correct quote prove the answer? No; it demonstrates traceability but
  claim entailment and educational accuracy require evaluation/human oversight.
- Why reject concurrent requests? Limited local CPU capacity; explicit overload
  avoids an unbounded queue. A production deployment needs a stronger strategy.
- How can quality and costs be monitored? Per-request retrieval and generation
  latency, selected evidence counts and token usage provide operational
  measurements; a later evaluation module should measure answer quality.

## 9. Actual Codespace verification — 26 December 2026

- Unit tests: 6/6 passed.
- Request validation: Passed.
- Out-of-domain and empty-scope abstention: Passed.
- Real LLM generation and citation validation: Passed.
- Response time: 18,022 ms.
- Model outage handling: Passed (HTTP 503).
- Real API integration: Passed.
- Human review required.
- Paid services used: None.
