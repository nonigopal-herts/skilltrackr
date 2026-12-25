# ST-001-06 — Semantic search

## 1. Purpose

Retrieve educational modules by semantic meaning with the verified 33 stored embeddings, rather than relying only on lexical coincidence.

## 2. Implementation

The SQL function computes exact cosine similarity (1 minus pgvector cosine distance) for eligible chunks and returns the best evidence chunk per module, with deterministic ordering and provenance. It validates the 384-dimensional, approximately unit-normalised query vector. Only published synthetic/mock modules with current sources and compatible non-null embeddings can participate. For this tiny corpus exact retrieval is sufficient; approximate indexing is deferred until benchmarked.

The local Python query tool reuses the pinned CPU model and actual tokenizer validation from ST-001-04. It writes only validated finite numeric vector literals and a bounded integer limit, never raw query text, into read-only SQL. The model is loaded per CLI invocation. The same interface will later be integrated with the application API.

No arbitrary confidence threshold is imposed: a nearest result is not necessarily relevant. Hybrid ranking and labelled retrieval evaluation will follow. Scores are cosine similarity, not correctness probabilities.

## 3. Files

- backend/src/sql/migrations/003_module_semantic_search.sql
- backend/src/sql/moduleExplorer.ts (ordered initializer)
- backend/tests/sql/module_explorer_semantic_search.sql
- parsing/search_module_semantic.py
- parsing/tests/test_module_semantic_search.py
- This README

## 4. Commands and verification

1. Run the complete Python unit suite (no model loading):

       python3 -B -m unittest discover -s parsing/tests -p 'test_module_*.py' -v

2. Apply the database migration:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/003_module_semantic_search.sql

3. Run SQL assertions:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_semantic_search.sql

   Expected: ST-001-06: semantic self-match, dimensions, limits and source scope checks passed. This validates mechanical retrieval against already stored vectors, not independent query relevance.
4. Real natural-language query; inspect ranked results:

       (set -o pipefail; "$HOME/.venvs/skilltrackr-embeddings/bin/python" -B -m parsing.search_module_semantic "Find related passages by meaning and answer questions with cited evidence" --limit 5 | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"')

   ST106 is an intended relevant result; record actual ranking and scores, not an assumed result. This is a smoke example, not an evaluation dataset.

### Verification status

New offline unit tests and patch application verified in a temporary Git fixture. Real query encoding and PostgreSQL execution remain pending in the target Codespace. Full backend integration pending.

## 5. Security and limitations

- Only synthetic/mock content; no external inference API or paid service.
- No dynamic SQL from user text. Future APIs must parameterise queries and enforce authentication and permitted content scope.
- A model ID and dimension do not by themselves establish quality. The pinned loader is required for consistent query embeddings.
- No confidence claim, OOD rejection, hybrid retrieval, LLM answers or generalised ranking metrics yet.
- CLI reloads the model; a local persistent process can improve latency later.

## 6. Git and rollback

    git add backend/src/sql/moduleExplorer.ts backend/src/sql/migrations/003_module_semantic_search.sql backend/tests/sql/module_explorer_semantic_search.sql parsing/search_module_semantic.py parsing/tests/test_module_semantic_search.py docs/commits/ST-001-06/README.md
    git diff --cached --check
    git commit -m "feat(ST-001-06): implement module semantic search"
    git push

Do not stage the installer or cache. Code rollback does not remove a database function; review any targeted DB rollback separately.

## 7. Interview learning

**What is semantic search?** Represent query and text in the same embedding space, compare distances, and rank evidence by similarity.

**Why cosine similarity?** It compares vector orientation; normalised nonzero vectors offer consistent comparison. This does not guarantee relevance.

**Why use both keyword and semantic search?** Keyword retrieval finds exact domain terminology, while semantic retrieval can identify related meaning with different words. The next task combines them.

## 8. Actual Codespace verification — 25 December 2026

- Database regression tests: Passed.
- Actual query embedding and cosine retrieval: Passed.
- ST106 ranked first: 0.5375.
- ST108 ranked second: 0.4619.
- Lower-ranked results require relevance evaluation.
