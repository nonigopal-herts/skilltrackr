# SkillTrackr — demonstration and verification guide

This guide is for a technical reviewer or interview demonstration. It describes the existing local portfolio; it does not require an AWS/Azure account, a paid model API, a live Canvas account or personal learner data.

## 1. Start the prepared demo

Use the branch `develop/skilltrackr-v2` in a private Codespace. The verified development environment used two CPU cores and approximately 8 GiB of memory. The launcher needs existing Node/frontend dependencies, Docker Compose, PostgreSQL 16 with pgvector, Python's embedding environment, the local LLM and the prepared catalogue, embeddings, review queue and Canvas staging records.

```bash
bash parsing/install_legacy_dependencies.sh  # once
bash frontend/scripts/run_module_explorer_demo.sh --portfolio
```

The shared 8002 worker also exposes the original CV parsing and batch embedding contracts in portfolio mode. It uses the existing skill aliases and PDF/DOCX packages in the same Python environment, with deterministic phrase matching instead of loading the historical spaCy model. The source-checked career catalogue is activated transactionally; only new or changed resources (or missing vectors) are embedded. The source-checked manifest is the only course seed. For existing databases, the explicit [backup-first catalogue cleanup](commits/ST-010-03/README.md) removes inactive historical course data and its feedback only; it is never part of normal startup. Educational reports and user data unrelated to historical courses are preserved. Unknown terms and durations are shown honestly. See [ST-010-02](commits/ST-010-02/README.md). Wait for embedding and LLM readiness; open privately forwarded port 5173 at the root URL. Do not publicly forward the database, API, embedding or model ports. Stop the launcher with Ctrl+C before launching acceptance tests. If a port is busy, stop the existing service deliberately rather than killing unrelated processes.

### Setup references for a fresh environment

The original project's setup and architecture are documented in [the preserved dissertation README](../README.dissertation.md). The new demo depends on the incremental setup steps recorded below; a clean-machine bootstrap has not been verified as part of this documentation update.

| Component | Existing instructions |
| --- | --- |
| Catalogue schema, synthetic seed and chunk generation | [Schema](commits/ST-001-01/README.md), [seed](commits/ST-001-02/README.md), [chunking](commits/ST-001-03/README.md) |
| Local embedding model and ingestion | [Embedding setup](commits/ST-001-04/README.md) |
| Search functions and API | [Keyword](commits/ST-001-05/README.md), [semantic](commits/ST-001-06/README.md), [hybrid](commits/ST-001-07/README.md), [API](commits/ST-001-08/README.md) |
| Local LLM setup and RAG | [RAG runtime](commits/ST-002-03/README.md), [RAG API](commits/ST-002-04/README.md) |
| Review queue | [Reviewer API/import](commits/ST-004-02/README.md), [versioned queue](commits/ST-007-05/README.md) |
| LMS staging | [Mock synchronisation](commits/ST-005-02/README.md) |
| Integrated launcher | [Portfolio](commits/ST-006-01/README.md) |

Use the documented synthetic data and keep secrets uncommitted. Model and dependency downloads may require network access. The live inference path uses local models.

## 2. Demonstrate the five tools

### Module Explorer — search and retrieval

1. Choose **Module Explorer** from the portfolio.
2. Search for `semantic search`, then compare keyword, semantic and hybrid results.
3. Inspect a result's source evidence and module details. Try a technical term or a paraphrase to explain the difference between text matching and learned similarity.

**Engineering explanation:** documents are split into deterministic chunks, embedded locally with all-MiniLM-L6-v2 (384 dimensions), and stored in PostgreSQL. Full-text search retrieves lexical matches; pgvector retrieves similar vectors. RRF combines ranked lists without treating their incompatible raw scores as identical probabilities. The visible evidence helps learners understand why a module appears. Similarity alone does not guarantee relevance.

### Learning Assistant — grounded generation

1. Open the module on relational database design and SQL (ST101) and navigate to the assistant with that module selected.
2. Ask: "Which two approaches to constructing SQL queries are compared in the database exercise?"
3. Inspect the generated claim, citation, exact source quotation, full source excerpt and review notice.
4. Ask an unrelated question, e.g. "What are the ownership and borrowing rules of Rust?" while remaining in ST101. Inspect an explicit insufficient-evidence response when the context gate rejects the question. This is a scope/heuristic example rather than a guarantee for every unsupported query.

**Engineering explanation:** a local embedding model retrieves candidate chunks. The backend builds bounded context, calls the CPU-hosted quantized Qwen2.5 1.5B model, validates structured responses against known source identifiers and exact quoted substrings, and rejects unsupported or invalid outputs. Citation validation is structural; a believable quotation may still not support a claim, so review remains necessary. The local 1.5B model is a resource-conscious prototype choice, not a claim of equivalent quality to larger models.

### AI Evaluation Lab — measure rather than assume

1. Open the evaluation view and select the technical dataset v2.
2. Compare Precision@5, Recall@5, MRR@5 and no-match behaviour across all three retrieval methods; change the cutoff to inspect the stored results.
3. Open the RAG quality view: five answered cases, three abstentions, structural citation checks and review rubrics.
4. Select **Quotation improvement**. Compare the same five claims and full excerpts alongside their before/after quotations.
5. Inspect the provenance and the preliminary review rationale for the partially supported quotation.

**Engineering explanation:** the benchmark freezes labelled questions, source IDs, hashes and outputs so changes can be compared reproducibly. Precision measures relevance among returned items; recall measures recovery of labelled relevant items; MRR rewards an early first relevant result. In technical v2, semantic/hybrid Recall@5 and MRR@5 were 1.0 on the 21 positive cases, but both methods returned results in all three no-match cases. The RAG context gate is therefore valuable. The paired quotation review improved 0/5 to 4/5 fully supportive quotations, on an AI-assisted preliminary review; it did not change the generated claim texts, full excerpts or fully met answer rubrics. The five examples are not a held-out evaluation.

### Human Review — accountable oversight

1. Open the human review tool while signed out. Observe authentication refusal.
2. For authorized access, register a separate local demo account. While the database is running, the operator can explicitly grant the account the reviewer permission:

```bash
bash backend/scripts/set_review_permission.sh grant YOUR_REGISTERED_EMAIL
```

3. Sign in with that account and inspect the ten frozen baseline review items (five from each dataset). Filter by dataset/status and inspect sources, claims, rubric and original model output.
4. Explain the approve/edit/reject workflow without making a fabricated academic decision. Use the disposable-database browser acceptance suite to demonstrate all decision paths. The refined quotation comparison remains separate from these baseline review records.
5. Revoke local demo access when appropriate:

```bash
bash backend/scripts/set_review_permission.sh revoke YOUR_REGISTERED_EMAIL
```

**Engineering explanation:** the server verifies a signed session and active reviewer assignment on every request. The decision actor comes from that session, not from a client-provided ID. A final decision preserves the frozen original answer; edits must cite actual evidence and do not automatically publish an answer. An independent subject expert still needs to assess answer quality. Reviewer authorization is not a substitute for institutional identity integration or a production security review.

### Canvas Staging — controlled LMS integration

1. Open the Canvas dashboard and inspect sync history, four staged modules and six source page documents.
2. Search the staged content using a technical query, inspect the source identifiers, extracted page text and document hashes.
3. Compare the separate public Module Explorer catalogue (15 synthetic modules); staged content is excluded from public retrieval and RAG.

**Engineering explanation:** a local Canvas-shaped HTTP mock exercises pagination and content extraction. The ingestion job validates the snapshot, tracks revisions and content fingerprints, and stages it instead of publishing it automatically. This is a pattern for bringing approved learning content into a searchable archive. A real Canvas integration would additionally require authorized API credentials and scopes, institutional agreement, retention rules and production operational support. LTI 1.3 is not implemented.

## 3. Verify the project properly

Run these from the repository root, stopping any active demo launcher first. Browser tests require installed Playwright Chromium and operating-system dependencies. These are existing scripts; no tests are silently replaced with mocks in this documentation change.

| Scope | Verification command |
| --- | --- |
| Module Explorer | `bash frontend/scripts/run_module_explorer_demo.sh --acceptance` |
| Real local RAG and outage handling | `bash frontend/scripts/run_module_explorer_demo.sh --rag-acceptance` |
| Evaluation and quotation comparison | `bash frontend/scripts/run_evaluation_acceptance.sh` |
| Human Review API | `bash backend/scripts/test_review_queue.sh` |
| Human Review browser | `bash frontend/scripts/run_review_acceptance.sh` |
| Canvas staging | `bash backend/scripts/test_canvas_staging.sh` |
| Full five-tool integration | `bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance` |

The integrated acceptance test checks real hybrid retrieval and scoped navigation, actual local model response or explicit abstention, saved evaluation views, reviewer sign-in and unauthenticated refusal, real staging inventory and source isolation, and desktop/mobile navigation. It complements, but does not replace, focused module suites. See the [latest recorded full integration run](commits/ST-007-06/README.md) and [focused quotation comparison](commits/ST-008-04/README.md).

Check results rather than assuming a successful shell exit means the system is universally correct: inspect the test assertions, expected coverage, report provenance, model output, and limitations. Review the exact stored quotations and sources rather than treating an 8/8 status match as answer accuracy.

## 4. Connect the implementation to educational software practice

| Responsibility | Demonstrable evidence | Next step beyond this prototype |
| --- | --- | --- |
| Discovery and accessible educational product design | Searchable modules, grounded assistance, keyboard/focus/mobile acceptance | Pilot with academic staff and learners; measure learning value; undertake full accessibility audit |
| Full-stack integration and maintainability | React/Vite, Express/TypeScript, Python, PostgreSQL, migrations, versioned tests and release history | Production deployment and team-owned support documentation |
| Responsible AI | Source grounding, explicit abstention, structural validation, paired evaluation, human review | Independent subject-expert review; larger held-out benchmark |
| Secure data and LMS integration | Synthetic sources, scoped search, authorized reviewers, mock Canvas and staging | ICT-approved identity, Canvas scopes, privacy assessment/DART, retention and threat modelling |
| Service operation | Local startup checks, explicit model outages, request latency and token usage | Production monitoring, alerting, service objectives, incident runbooks and cost management |

This is evidence of a practical development workflow and a local proof of concept. It is not a live institutional service, a WCAG conformance claim, a completed privacy assessment or validated educational effectiveness study.
