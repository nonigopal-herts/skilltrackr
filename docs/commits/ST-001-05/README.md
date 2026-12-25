# ST-001-05 — Keyword search

## 1. Purpose

Make the educational archive searchable using PostgreSQL full-text search, independent of model availability. This supports exact terminology and later hybrid retrieval.

## 2. Implementation and decisions

The search_module_keywords SQL function parses user text with plainto_tsquery using the same English configuration as stored tsvectors. The parser treats words as lexical terms (AND matching) rather than raw SQL or raw tsquery syntax. Empty, stop-word-only and overlong queries return no results. Queries are bounded to 300 characters and results to 1–50.

The function searches both the weighted module metadata index and the chunk index. It selects the highest ranked current chunk per module and combines normalised ts_rank_cd scores using initial experimental weights of 0.65 metadata and 0.35 chunk. Tie-breaking is deterministic; each module appears once. Score is a retrieval ranking value, not a confidence probability. The existing GIN indexes can support the matching predicates, although PostgreSQL may choose a sequential scan for tiny tables.

Only published synthetic/mock modules are eligible; only current documents contribute chunk evidence. Metadata-only matches may have null chunk IDs/excerpts. The result carries provenance, document revision and chunk ID when evidence is available. This function is not an API or authorisation boundary; later authenticated endpoints must enforce data access.

The boot initializer now applies the two migrations in order within its existing transaction. The standalone migration is safe to rerun for its original function signature. No existing tables or data are overwritten.

## 3. Files

- backend/src/sql/migrations/002_module_keyword_search.sql — SQL function.
- backend/src/sql/moduleExplorer.ts — ordered boot migrations.
- backend/tests/sql/module_explorer_keyword_search.sql — regression checks.
- This README.

## 4. Commands and verification

1. Apply the migration locally:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/002_module_keyword_search.sql

   Expected: CREATE FUNCTION. Repeat unchanged to verify re-execution.
2. Run database regression tests and an example search:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_keyword_search.sql

   Expected notice: ST-001-05: keyword relevance, evidence, limits and source scope checks passed. The test uses the verified 15-module corpus and adds temporary draft/retired fixtures within a rollback-only transaction. It checks ranking, provenance, empty and invalid input, duplicate prevention and exclusion of draft/retired evidence.

### Verification status

Patch application and installer shell syntax verified using a temporary Git fixture against the fetched initializer. Actual PostgreSQL function execution and regression tests remain pending in the target Codespace. Full backend startup remains deferred. No general retrieval quality benchmark is claimed.

## 5. Security and limitations

- Static SQL; no concatenated dynamic query. API calls should pass arguments as parameters.
- Published/current synthetic content only. Authentication and course-level access controls must be added before any non-demo content.
- English full-text search handles stemming, not semantic synonyms; compound terms may fail when words do not co-occur in one metadata or chunk text.
- Scores are initial heuristics. Evaluate them against labelled queries during hybrid search and evaluation tasks.
- Source excerpts remain plain untrusted text; downstream UI and LLM need appropriate handling.

## 6. Git and rollback

    git add backend/src/sql/moduleExplorer.ts backend/src/sql/migrations/002_module_keyword_search.sql backend/tests/sql/module_explorer_keyword_search.sql docs/commits/ST-001-05/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-05): implement educational module keyword search"
    git push

Do not stage the installer. Code rollback does not remove the function from a live database; review and remove the specific function only if no later consumer depends on it. Never delete the database volume.

## 7. Interview learning

**Why full-text search rather than LIKE?** It uses lexemes, linguistic stemming and indexed matching rather than naive string containment.

**Why rank metadata and chunks?** Metadata captures module-level intent; chunks provide source evidence. Selecting a representative chunk reduces duplicate module results.

**Why not rely solely on semantic search?** Exact terms, codes and domain-specific vocabulary can be crucial. Hybrid retrieval combines complementary signals.

## 8. Actual Codespace verification — 25 December 2026

- SQL function creation: Passed.
- Keyword ranking, evidence, limits and source scope tests: Passed.
- Query "semantic search": ST106 ranked first (0.3696).
- Regression test rollback: Successful.
