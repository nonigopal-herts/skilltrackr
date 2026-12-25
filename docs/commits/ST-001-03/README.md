# ST-001-03 — Deterministic text processing and chunking

## 1. Purpose

Transform published, current, synthetic educational source documents into small, evidence-preserving retrieval units for Module Explorer and future RAG. This implementation runs locally without a model or paid service.

## 2. Design

The Python function tokenises by whitespace, keeps original words and punctuation in order, normalises whitespace, and uses a 55-word window with ten overlapping words. It prefers a sentence boundary in the last quarter of a window when that boundary is safe. This deterministic heuristic is suitable for the short demonstration documents and avoids cutting every sentence at an arbitrary boundary. It may still split sentences or clauses, especially long sentences.

The values are word counts, not exact model-token counts. The database token_count field stays NULL until an actual tokenizer is used. The next embedding stage must check the model's true token limit and reject/truncate deliberately rather than silently treating words as tokens. Chunk identifiers and document revisions are preserved on unchanged runs.

The workflow exports ordered JSON from published, current synthetic/mock Canvas documents, validates unique UUIDs, nonempty/bounded bodies and SHA-256 hashes, then creates a SQL import. Base64 preserves UTF-8 safely and prevents source content from becoming executable SQL; it is not encryption. A transaction advisory lock and database-side hash/source checks protect against a document revision changing between export and import. A changed existing chunk set is rejected rather than silently overwritten, avoiding stale embeddings and citations.

## 3. Files

- parsing/module_chunking.py — reusable pure chunking algorithm.
- parsing/chunk_module_documents.py — bounded JSON validation and SQL generator.
- backend/scripts/export_module_documents.sql — scoped catalogue export.
- parsing/tests/test_module_chunking.py — standard-library unit tests.
- backend/tests/sql/module_explorer_chunks.sql — database assertions.
- This README.

## 4. Commands and verification

1. From the repository root, run the unit tests:

       python3 -m unittest discover -s parsing/tests -p test_module_chunking.py -v

   Expected: all tests pass, covering limits, exact overlap, reconstruction, sentence boundary choice, determinism, invalid input, hash validation, duplicate IDs, Unicode and safe SQL transport.
2. Check the PostgreSQL container is running: docker compose ps db.
3. Run the pipeline in a subshell with pipefail:

       (set -o pipefail; docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/scripts/export_module_documents.sql | python3 -m parsing.chunk_module_documents | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"')

   Expected: 30 documents processed; chunk count depends on source lengths. Repeat unchanged; expected INSERT 0 0, unchanged document and chunk totals. Each execution validates the input completely before emitting SQL.
4. Run read-only database tests:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_chunks.sql

   Expected notice includes 30 source documents and the actual chunk count. The tests verify published/current document coverage, contiguous indices, size limits and grounded text.
5. Stage only intended implementation files and run git diff --cached --check.

### Verification status

Local standard-library unit tests: 7 passed. Offline full fixture simulation: 30 documents and 33 chunks; deterministic output and grounded text checks passed. Patch application subsequently checked against a temporary Git fixture. Actual target PostgreSQL execution remains pending. No embeddings or semantic retrieval performance are claimed.

## 5. Security, limitations and future work

- No external requests, real student records or credentials. Only the published/current synthetic and mock Canvas sources are exported.
- Hash checking establishes content consistency, not source authenticity or permission. Future APIs need their own access control.
- Export and import share a development database; the importer validates source status again. If source text changes, re-export and rechunk a new revision.
- Inputs are deliberately limited to 200 documents, 50,000 characters per source and four million characters overall; production scale would require batching.
- SQL output may contain encoded content; do not save or log real private data. Base64 is not a privacy control.
- The importer never deletes or modifies existing chunk text/embeddings. A reviewed revision/rechunk strategy is required when changing the algorithm.
- Python whitespace word counts do not equal subword tokenizer counts. No embedding, LLM or chunk quality benchmark is included.

## 6. Git and rollback

    git add parsing/module_chunking.py parsing/chunk_module_documents.py parsing/tests/test_module_chunking.py backend/scripts/export_module_documents.sql backend/tests/sql/module_explorer_chunks.sql docs/commits/ST-001-03/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-03): add deterministic educational document chunking"
    git push

Do not stage the installer or Python cache files. A source-code revert does not remove database chunks; any data cleanup must be targeted, transactional and reviewed. Do not remove the database volume.

## 7. Technical learning and interview questions

**Why chunk instead of embedding whole documents?** Smaller units can focus retrieval on relevant passages and preserve the evidence used by an answer.

**Why overlap?** A concept may cross a window boundary; repeated context reduces the chance of losing that relationship. Excessive overlap increases redundant retrieval and storage.

**Why sentence-aware windows?** A sentence boundary can retain more coherent meaning while keeping the window bounded.

**Why hash validation and idempotency?** They detect stale source snapshots and preserve stable chunk identity on repeat processing, allowing future embeddings and citations to remain associated with the right text.

**What is the limitation?** These are word windows, not exact model tokens or semantic segmentation, and the chunk sizes must be evaluated on the intended retrieval tasks.

## 8. Actual Codespace verification — 25 December 2026

- Python unit tests: 7/7 passed.
- Source documents processed: 30.
- Chunks generated and stored: 33.
- Database regression tests: Passed.
- Repeated ingestion: zero duplicate chunks.
- Idempotency: Passed.
- Paid services used: None.
