# SkillTrackr — Module Explorer

A local educational-technology portfolio extension of SkillTrackr, the original MSc course-recommendation project for career switchers. The extension demonstrates searchable learning content and traceable retrieval. It is a prototype using a synthetic catalogue, not an Imperial or University of Hertfordshire system.

## What it does

- Browse 15 original synthetic educational modules with learning outcomes, skills, prerequisites and current source documents.
- Search by keyword (PostgreSQL text search), meaning (MiniLM and pgvector), or combined rank (Reciprocal Rank Fusion).
- Inspect actual retrieved excerpts, document revision and the underlying current documents.
- Display ranking as retrieval relevance, not certainty or educational quality.
- Keep lexical search and catalogue available when local model inference is unavailable.

## Architecture

```mermaid
flowchart LR
  UI[React Module Explorer] --> P[Vite same-origin proxy]
  P --> API[Express API]
  API --> E[Local Python MiniLM embedding service]
  API --> PG[(PostgreSQL + pgvector)]
  E --> API
  PG --> API
  API --> UI
  Docs[Synthetic module documents] --> Chunk[Deterministic chunking]
  Chunk --> Emb[Local embedding ingestion]
  Emb --> PG
```

The embedding model is pinned to the same revision for document and query vectors. PostgreSQL provides weighted lexical retrieval and exact cosine retrieval over normalised 384-dimensional vectors. RRF combines independent ranks rather than incomparable raw scores. Human reviewers can trace retrieved text to a current document revision.

## Run locally in Codespace

With ST-001-01–09 applied, synthetic seed and chunk embeddings loaded, local embedding virtual environment ready, and original backend/frontend npm dependencies installed:

    bash frontend/scripts/run_module_explorer_demo.sh

Open the private forwarded port 5173 and navigate to /modules. There is no public deployment or paid AI API. Database remains in Docker; local backend/model/frontend processes are stopped with Ctrl+C.

## Verification

Install optional browser test tooling outside the repository:

    bash frontend/scripts/install_module_browser_tests.sh

Run the consolidated regression suite:

    bash ops/scripts/verify_module_explorer.sh

If browser tooling is unavailable, run the same unit/build/SQL/HTTP coverage without browser checks:

    bash ops/scripts/verify_module_explorer.sh --verify

Only report results actually executed. The detailed acceptance record is [ST-001-10](../commits/ST-001-10/README.md). Browser checks use desktop and 393px Chromium emulation; they are not evidence of real Safari or screen-reader compatibility.

## Project boundaries and next steps

This module addresses educational module discovery and evidence-grounded retrieval. It does not generate answers, implement genuine Canvas LTI launches, or demonstrate institutional data approvals. The initial catalogue is small, English-language and entirely synthetic. Further work includes RAG answer generation, labelled retrieval and output evaluation, human review, LMS integration and institutional security/accessibility review. No WCAG conformance or production readiness is asserted.

## Implementation history

- [ST-001-01](../commits/ST-001-01/README.md): database schema
- [ST-001-02](../commits/ST-001-02/README.md): synthetic module catalogue
- [ST-001-03](../commits/ST-001-03/README.md): deterministic chunking
- [ST-001-04](../commits/ST-001-04/README.md): local embeddings
- [ST-001-05](../commits/ST-001-05/README.md): keyword search
- [ST-001-06](../commits/ST-001-06/README.md): semantic search
- [ST-001-07](../commits/ST-001-07/README.md): hybrid ranking
- [ST-001-08](../commits/ST-001-08/README.md): REST API
- [ST-001-09](../commits/ST-001-09/README.md): learner interface
- [ST-001-10](../commits/ST-001-10/README.md): integration and acceptance
