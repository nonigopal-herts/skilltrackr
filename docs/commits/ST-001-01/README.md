# ST-001-01 — Module Explorer database foundation

## 1. Purpose

Introduce a searchable educational module archive shared by Module Explorer, future RAG and mock Canvas synchronisation. Preserve the original course catalogue and recommendation tables. No deployment, paid API or institutional data.

## 2. Technical design

| Table | Purpose |
|---|---|
| learning_modules | Stable source identity, educational metadata, publication flag and keyword index |
| module_documents | Source text, provenance, revision and SHA-256 content hash |
| module_chunks | Retrieval units, ordering, keyword index and optional vector/model pair |

A module has many documents and each document has many chunks. The source identity enables idempotent imports. Revision numbers and one current revision per source support future citations. Future ingestion will retire an old revision and insert the new one in the same transaction. Cascading deletes prevent orphan content; this MVP does not promise immutable audit retention.

The existing Sentence Transformer uses 384 dimensions, so the vector column matches it. Embeddings remain nullable until the ingestion sprint; vector and model must be present together. GIN indexes support keyword search. Exact vector retrieval is sufficient for a small demo; benchmark before adding an approximate index.

The additive, re-runnable migration runs inside a transaction with an advisory lock and is invoked after the existing initialisation. The SQL asset is included by the existing Dockerfile's src copy. A future dist-only release must package the SQL asset too. This is not a general migration framework.

## 3. Implementation

- backend/src/sql/migrations/001_module_explorer.sql — schema.
- backend/src/sql/moduleExplorer.ts — transactional initializer.
- backend/src/sql/init.ts — calls new initializer.
- backend/tests/sql/module_explorer_schema.sql — rollback-only regression assertions.
- This README.

## 4. Commands and verification

Use a clean development branch based on upstream commit 652e9a00733714d72289e7fab2049082096068c3.

1. git status -sb — confirm branch and intended changes.
2. git diff --check — inspect whitespace.
3. docker compose up -d --wait db — start only local PostgreSQL/pgvector; expected healthy database. Do not expose its forwarded port publicly.
4. Apply the schema; repeat to verify re-run behaviour:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/001_module_explorer.sql

   Expected: CREATE statements with no error; existing-object notices on repeat.

5. Run the schema integration checks:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_schema.sql

   Expected: notice ST-001-01: schema regression checks passed, followed by ROLLBACK. Checks cover uniqueness, foreign keys, vector size, vector/model pairing, full-text matching, source hash and cascade cleanup. No enduring test rows.

6. Run the existing backend TypeScript build when dependencies are installed; record actual errors, including pre-existing type errors, rather than claiming success. Verify full backend startup in the integration sprint.

### Verification status

Installer syntax and patch application were checked against the fetched original init.ts in a temporary Git fixture. Real PostgreSQL/pgvector execution and complete backend startup remain pending in the target Codespace. Do not mark this task complete before runtime tests.

## 5. Security, limitations and future work

- Only synthetic and mock Canvas source systems are accepted; no real learner data.
- Database constraints ensure integrity, not authorisation. Future APIs must enforce authentication, publication and appropriate access scope.
- Publication defaults to false. Retrieval must require published modules and current documents.
- Source URLs are untrusted metadata. Validate before presenting as links; never automatically fetch or execute their content.
- Hashes are not proof of source authenticity. Future ingestion must enforce immutable revisions; the schema alone permits updates.
- No LLM, ingestion, ranking, UI, live Canvas connection or deployment yet.
- Existing local Compose defaults/ports require review before external use.

## 6. Git and rollback

Stage precisely the task files after verification:

    git add backend/src/sql/init.ts backend/src/sql/moduleExplorer.ts backend/src/sql/migrations/001_module_explorer.sql backend/tests/sql/module_explorer_schema.sql docs/commits/ST-001-01/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-01): add module explorer database schema"
    git push -u origin develop/skilltrackr-v2

Do not stage the delivery installer. No force-push. Before commit, selectively restore/remove only intended changes if abandoning the task. After commit, use a reviewed revert, not a reset of shared history. Reverting source does not remove DB tables; plan a separate reviewed database rollback if needed. Never delete the DB volume to roll back.

## 7. Learning and interview questions

**Why separate modules, documents and chunks?** A module contains educational metadata. Documents hold original evidence; chunks are searchable units used by the future RAG pipeline. Separation supports traceability and revisions.

**Why pgvector and 384 dimensions?** Existing MiniLM embeds text as 384 numbers. Storing embeddings alongside relational data avoids a second database. The model and dimension must agree for meaningful similarity.

**Why GIN and exact vector search?** GIN enables indexed keyword retrieval; exact vector search is simple for a small corpus. Approximate retrieval introduces speed/recall trade-offs.

**Why transactions?** Schema changes should either all succeed or be rolled back, not leave partially applied tables.

**Why synthetic data?** It enables repeatable development without institutional or learner information. It does not prove real learning outcomes or live LMS integration.

## 8. Actual Codespace verification — 25 December 2026

- PostgreSQL 16 container: Healthy.
- pgvector and pgcrypto: Available.
- Migration execution and re-execution: Passed.
- SQL schema regression checks: Passed.
- Test transaction rollback: Successful.
- Git diff whitespace check: Passed.
- Full backend integration verification: Pending.
