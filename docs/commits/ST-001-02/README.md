# ST-001-02 — Synthetic educational module dataset

## 1. Purpose

Create a substantive, deterministic educational knowledge base for Module Explorer, subsequent chunking, retrieval, RAG, and evaluation. The fixture is original synthetic material, not copied Canvas content or official University of Hertfordshire/Imperial module data. It consists of 15 modules and two source documents per module (overview, learning guide).

## 2. Design

The topics include full-stack engineering, SQL, accessibility, security, machine learning, semantic search, responsible AI, AI evaluation, business analytics, governance, operations, marketing, strategy and learning design. This mix supports realistic near-neighbour and out-of-domain questions.

Each module has a deterministic source ID and code, difficulty, time estimate, skills, outcomes, prerequisites and descriptive text. The two documents use stable source keys. The overview combines description and structured metadata, while the learning guide contains a concrete fictional scenario. Source URLs are NULL because no external source is asserted; citations can later use module/document identifiers and revision.

The SQL fixture is a single source of truth; no network or Python packages are needed to load it. The transaction lock matches the preceding schema migration. A repeated unchanged seed preserves module IDs, document IDs, revision numbers and timestamps; only changed module attributes are updated. Changed document content retires the old current revision and creates a new revision, instead of silently changing a source citation. Existing courses, CVs and unrelated LMS records are untouched. No chunks or embeddings are generated yet.

## 3. Files

- backend/seeds/module_explorer.synthetic.sql — original synthetic dataset and seed logic.
- backend/tests/sql/module_explorer_seed.sql — read-only assertions for initial seed and unchanged repeat.
- This README.

## 4. Verification and commands

1. Confirm the prior database service remains healthy: docker compose ps db.
2. Apply the seed atomically:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/seeds/module_explorer.synthetic.sql

   Expected on initial load: 15 module inserts and 30 document inserts. Expected summary: 15 synthetic modules and 30 expected source documents.
3. Repeat exactly the same seed command. Expected: 0 changed module rows, 0 retired document rows and 0 inserted document rows for the unchanged fixture.
4. Run read-only assertions:

       docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/module_explorer_seed.sql

   Expected notice: ST-001-02: 15 modules / 30 current documents; repeated-seed checks passed. These check module and source counts, required metadata, provenance, content hashes and an example keyword match. The unchanged fixture test deliberately expects 30 total original revisions; update the expectation if the fixture is intentionally revised.
5. Inspect git status and stage only intended files; run git diff --cached --check before committing.

### Verification status at delivery

The fixture was validated offline for unique stable identifiers, required fields, and number of documents. Shell syntax and patch application were checked. PostgreSQL execution and repeated-seed regression verification are pending in the target Codespace. No accuracy or learning-outcomes claims are made.

## 5. Security and limitations

- Synthetic data only. No real student identities, CVs, credentials or institutional module records are included.
- Source IDs are namespaced st-demo-001 through st-demo-015 with source_system synthetic. The loader does not delete unrelated data or trust external URLs.
- SQL is designed to run inside psql -1 with ON_ERROR_STOP. Do not run statements individually against an external database.
- Only published modules and current document revisions should be eligible for future retrieval. Application access-control enforcement belongs to later API work.
- A 15-module catalogue is a demonstration corpus, not a representative academic catalogue. It is suitable for an MVP, not claims of general model performance.
- Text chunking, embeddings and semantic retrieval are later tasks.

## 6. Git workflow

    git add backend/seeds/module_explorer.synthetic.sql backend/tests/sql/module_explorer_seed.sql docs/commits/ST-001-02/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-02): seed synthetic educational module catalogue"
    git push

Do not stage the installer. Before committing, verify actual target execution and add those results to this README. Do not remove database volumes to revert the seed. Reverting Git changes does not remove database contents; any cleanup requires a reviewed, targeted transaction, taking later document/chunk dependencies into account.

## 7. Technical learning and interview questions

**Why synthetic educational content?** It gives a stable, shareable, controlled corpus without institutional content or student data.

**Why deterministic IDs?** The same source can be synchronised repeatedly without duplicate modules or broken references.

**Why maintain document revisions?** A cited answer should identify the specific source content that existed at the time; retiring an old revision preserves traceability.

**Why use both overview and learning guide?** The overview contains learning metadata; the guide provides concrete context for retrieval and answer-grounding tests.

**Why not generate embeddings now?** Corpus verification should precede processing. Chunking and embeddings will become individually testable steps.

## 8. Actual Codespace verification — 25 December 2026

- Initial seed: 15 modules and 30 documents inserted.
- Repeated seed: zero new or modified records.
- Idempotency: Passed.
- Database regression tests: Passed.
- Test transaction rollback: Successful.
