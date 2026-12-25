# ST-001-07 — Hybrid educational module search

## 1. Purpose

Combine exact keyword matches with meaning-based semantic retrieval, so a learner can find modules using both recognised terminology and natural-language paraphrases. This completes the database-level retrieval layer, not a generative RAG assistant.

## 2. Technical design

### 2.1 Reciprocal Rank Fusion (RRF)

Retrieve up to 50 distinct modules from each of the existing keyword and semantic functions, deterministically ordered by descending score, module code and ID. Assign each branch its own one-based rank and full-outer-join on module ID.

The fused score is:

    RRF = 1 / (60 + keyword_rank) + 1 / (60 + semantic_rank)

A missing rank contributes zero; both branches have equal weight. For example, rank 1 in both branches yields 2/61 ≈ 0.032787. Rank 1 in just one yields 1/61 ≈ 0.016393. This avoids treating incomparable ts_rank_cd values and cosine similarities as if they shared a calibrated scale. The constant 60 and window 50 are initial design choices, not optimised parameters. Final results are sorted by fused score, module code, and ID.

### 2.2 Evidence and scope

The existing search functions restrict retrieval to published synthetic/mock Canvas modules and current document revisions. Return one result per module, keeping the evidence document ID, revision, chunk ID, and excerpt together. Prefer keyword chunk evidence if available, otherwise semantic chunk evidence. If neither exists, leave all evidence fields null. Return the two raw scores and branch ranks for explanation and subsequent evaluation. They are not probabilities or confidence scores.

### 2.3 Query workflow

A local CLI validates the query and limit, uses the pinned MiniLM model to produce a 384-dimensional unit-normalised vector, encodes query text as UTF-8 base64 for the SQL transport, and emits a read-only SQL transaction. No paid API or cloud deployment is needed. The database also rejects blank/overlong query input and invalid vectors. The database clamps limits to 1–50; the CLI rejects limits outside that range.

## 3. Changed files

- backend/src/sql/moduleExplorer.ts — registers migration 004 after both retrieval branches.
- backend/src/sql/migrations/004_module_hybrid_search.sql — additive RRF function.
- backend/tests/sql/module_explorer_hybrid_search.sql — regression checks with temporary fixtures rolled back.
- parsing/search_module_hybrid.py — local query encoder and SQL CLI.
- parsing/tests/test_module_hybrid_search.py — deterministic fake-model tests.
- This README — implementation and verification record.

## 4. Verification and commands

### 4.1 Python unit tests

    python3 -B -m unittest discover -s parsing/tests -p 'test_module_*search.py' -v

Package authoring verification: 8/8 search CLI tests passed (4 new, 4 existing). No model download is required for fake-model tests. Codespace repeat is recommended to detect environment issues.

### 4.2 Install the SQL migration

    docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/004_module_hybrid_search.sql

Expected: advisory lock and CREATE FUNCTION; transactional execution, no data deletion. The migration can be reapplied. Existing migrations 001–003 and embeddings must already be available.

### 4.3 SQL regression

    docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_hybrid_search.sql

Expected: ST-001-07 notice and ROLLBACK. Tests RRF arithmetic, top result for a self-match fixture, unique results, limits, evidence consistency, invalid input, keyword-only and semantic-only candidates, draft and retired scope. Requires the original synthetic corpus and real embeddings from ST-001-04.

### 4.4 Real model smoke test

    (set -o pipefail; "$HOME/.venvs/skilltrackr-embeddings/bin/python" -B -m parsing.search_module_hybrid "semantic search" --limit 5 | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"')

Expected: five distinct modules and their ranks, fused score, evidence, with ST106 expected to rank highly. Actual ranking depends on real embedding retrieval; do not record a pass without the output. The pipefail setting propagates Python failures rather than treating an empty SQL input as success.

### 4.5 Verification summary

Authoring-environment CLI tests passed. PostgreSQL execution, real model output, Codespace test repeat and full backend integration are pending until separately verified. No production deployment performed.

## 5. Security and limitations

- CLI checks length, NUL, integer limit and vector validity. SQL transport contains only base64 text, a checked numeric vector and a bounded integer. Future REST implementation should use parameterised queries instead of generating SQL.
- Both branch functions retain current published-source filtering. The new function does not add authentication or authorisation; it is restricted to the existing synthetic/mock catalogue design. Real institutional content needs access policy and approvals.
- Local CLI is read-only. Migration is additive and transactional, and SQL regression fixtures are rolled back.
- Ranking weights, window size and RRF constant are uncalibrated. Semantic search can return weak matches without a relevance threshold; a score is not a certainty estimate. Evaluate retrieval with labelled examples before wider use.
- Corpus is small, English-language and synthetic. Exact pgvector scanning is deliberate for this demo; performance at larger scale is not established.
- Evidence selection is a deterministic retrieved excerpt rather than generated citations. RAG answer generation, human review, API, UI, and production monitoring remain later tasks.
- No external paid inference requests or deployments are introduced.

## 6. Git lifecycle

Stage only the tracked implementation files after successful verification; leave local installer scripts untracked.

    git add backend/src/sql/moduleExplorer.ts backend/src/sql/migrations/004_module_hybrid_search.sql backend/tests/sql/module_explorer_hybrid_search.sql parsing/search_module_hybrid.py parsing/tests/test_module_hybrid_search.py docs/commits/ST-001-07/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-07): fuse keyword and semantic module rankings"
    git push
    git log -1 --oneline

For a committed change, use git revert <commit-hash> on the development branch after checking dependent changes. Reverting files leaves the already-installed SQL function in the local database. If rollback of that function is necessary, remove dependent code first, back up the database where needed, and run DROP FUNCTION IF EXISTS search_module_hybrid(text, vector, integer) in a reviewed transaction; no CASCADE. Do not delete the earlier migrations or reset shared history.

## 7. Interview preparation

**Why use RRF instead of averaging the two scores?** Keyword relevance and cosine similarity have different scales and distributions. Rank fusion uses ordinal positions, improving interpretability without pretending scores are calibrated.

**What happens when a result appears in only one branch?** It remains eligible and receives one reciprocal-rank contribution. A result appearing in both receives both contributions. This helps avoid missing lexical-only or semantic-only candidates.

**What is the role of pgvector?** It supplies exact cosine retrieval over normalised MiniLM vectors; PostgreSQL text search supplies lexical relevance. Both return one candidate per module before fusion.

**What makes this useful in education?** Learners can use unfamiliar wording while still finding modules by course terminology. Source revision and excerpt support traceability and review, but do not prove teaching effectiveness.

**How would you evaluate it?** Compare keyword, semantic and hybrid retrieval against a labelled query set using Recall@k, MRR and nDCG, plus educator review of retrieved evidence. Tune RRF only on development data and reserve held-out cases for evaluation.

**What if the model or embedding generation fails?** The CLI reports failure; it does not falsely label a keyword-only query as hybrid. A future API may offer an explicitly labelled keyword fallback.

## 8. Actual Codespace verification — 25 December 2026

- SQL regression tests: Passed.
- RRF, ranking and single-branch retrieval: Passed.
- Evidence consistency and source scope: Passed.
- Actual hybrid search: Five modules returned.
- ST106 and ST108 achieved equal RRF scores of 0.032522.
- Test transaction rollback: Successful.
- Retrieval quality against labelled datasets: Pending.
