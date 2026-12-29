# SkillTrackr — Educational Technology & Applied AI

A full-stack educational software portfolio extending my MSc dissertation at the University of Hertfordshire, originally designed to recommend courses and career paths for career switchers based on their skills.

The extension demonstrates how a learning technology team could make module information searchable, deliver source-grounded learning assistance, evaluate AI output, introduce human review, and integrate learning-platform content safely. Built through iterative, AI-assisted development with versioned commits and local verification.

**Scope:** working local prototype with synthetic educational content. No paid AI APIs, live institutional LMS connection or production cloud deployment.

[Demo and verification guide](docs/PORTFOLIO_DEMO.md) · [Original MSc project](README.dissertation.md) · [Technical development records](docs/commits/)

## Five connected tools

| Tool | Educational purpose | Implementation |
| --- | --- | --- |
| Module Explorer | Help learners find relevant technical modules | PostgreSQL full-text search, pgvector semantic search, reciprocal rank fusion (RRF), evidence and source details |
| Learning Assistant | Answer questions using available learning material | Hybrid chunk retrieval, bounded context, local Qwen2.5 1.5B Instruct, validated citations, explicit insufficient-evidence responses |
| AI Evaluation Lab | Compare retrieval and assess AI output quality | Versioned datasets, Precision@K, Recall@K, MRR, response behaviour, citation checks, rubric and quotation comparisons |
| Human Review | Enable authorized people to inspect and decide on AI answers | Frozen originals, role-based access, approve/edit/reject, evidence checks and attributable final decisions |
| Canvas Staging | Demonstrate controlled ingestion of LMS learning content | Local Canvas REST mock, pagination, content fingerprints, revision-controlled staging, sync history and public-catalogue isolation |

## Architecture

![SkillTrackr architecture: React and Express, PostgreSQL and local AI models, Canvas mock ingestion, evaluation reports and human review](./img/skilltrackr-portfolio-architecture.svg)

[View full-size architecture](./img/skilltrackr-portfolio-architecture.svg). The PostgreSQL blocks represent the same database with distinct data scopes.

The original dissertation's résumé parsing and recommendation features are preserved separately. The new educational catalogue contains 15 synthetic modules, 30 source documents and 33 embedded chunks.

## Measured results

The following are actual local development-set observations, not production or independently validated educational outcomes.

### Technical retrieval benchmark — dataset v2

24 technical requests per method (21 positive, 3 no-match); K = 5. Positive-case macro metrics exclude no-match queries.

| Method | Precision@5 | Recall@5 | MRR@5 | No-match return rate | Mean request latency |
| --- | ---: | ---: | ---: | ---: | ---: |
| Keyword | 0.0952 | 0.4048 | 0.4286 | 0/3 | 3.49 ms |
| Semantic | 0.2762 | 1.0000 | 1.0000 | 3/3 | 76.36 ms |
| Hybrid | 0.2762 | 1.0000 | 1.0000 | 3/3 | 52.99 ms |

Semantic and hybrid retrieval found every labelled relevant module within the top five in this small dataset. Both also returned results for every no-match query; retrieval relevance is not an answer-confidence score.

[Technical retrieval report](evaluation/reports/retrieval-technical-v2.json)

### RAG output and evidence quality

- Five of five answerable questions answered; three of three unsupported questions abstained in both recorded technical runs.
- Five of five answered payloads passed independent structural citation checks; this does not establish factual accuracy.
- An AI-assisted preliminary paired review found fully supporting quotations improved from **0/5 to 4/5**, with one partially supporting quotation, while the five claim texts and full cited excerpts stayed unchanged.
- Four of five answer rubrics were fully met before and after refinement. Independent human academic review is pending.

[Baseline RAG report](evaluation/reports/rag-technical-v2.json) · [Refined run](evaluation/reports/rag-technical-v2-quote-refined.json) · [Paired comparison](evaluation/reports/rag-technical-v2-quote-comparison.json)

The comparison isolates a quotation-selection improvement; it is not a claim that overall answer accuracy, generalization or educational effectiveness improved.

## Run the local demonstration

From the **prepared** development Codespace, with the database, dependencies, local models and synthetic data already initialized:

```bash
bash parsing/install_legacy_dependencies.sh  # once, shared embedding environment
bash frontend/scripts/run_module_explorer_demo.sh --portfolio
```

The full launcher starts the original résumé/course workflow and the five educational tools. The original course directory uses a source-checked snapshot of 150 real learning resources across seven providers. The source-checked manifest is the only course seed. Historical records are excluded from active retrieval; existing databases can explicitly remove them with the backup-first [cleanup procedure](docs/commits/ST-010-03/README.md). See [catalogue scope and limitations](docs/commits/ST-010-02/README.md). CV parsing uses the original skill/synonym CSV with bounded deterministic phrase matching in the shared local worker (the historical standalone spaCy parser remains in the repository). Only the existing local MiniLM instance is loaded. Open the root URL on privately forwarded port 5173. Keep other service ports private. For the integration smoke test:

```bash
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance
```

See the [demo guide](docs/PORTFOLIO_DEMO.md) for the setup references, a five-tool walkthrough, focused test commands and known limitations. A clean-machine setup is not independently verified by this documentation change.

## Engineering practices and evidence

- Database migrations, repeatable seeds, deterministic chunking and repeat-import checks.
- Bounded API requests, parameterized SQL, validation, explicit model-service failures and scoped source access.
- Local prompt-injection regression tests and exclusion of unpublished Canvas staging content from public search/RAG.
- Reviewer authentication and explicit permission assignment; preservation of original answers and evidence.
- Automated Python, Node, SQL and real browser tests, including keyboard access, focus, and 393px/320px mobile reflow.
- Frozen benchmark datasets/reports with hashes, model and run provenance, and documented limitations.

See the [integration verification](docs/commits/ST-007-06/README.md) and [quotation comparison implementation](docs/commits/ST-008-04/README.md). The five-module integration passed again after quotation refinement. The new full-project acceptance workflow additionally exercises the original APIs with synthetic fixtures; its latest Codespace result needs verification.

## Limits and next steps

The Canvas adapter is tested against a local mock, not a live university instance or LTI 1.3 launch. The educational module catalogue and evaluation examples are synthetic; the separate career-resource catalogue contains source-checked external links. The small, developer-labelled benchmark needs larger independent evaluation and genuine academic/learner feedback. The reviewer workflow is implemented, but it is not evidence of independent academic approval. Accessibility checks are not WCAG certification; security regressions are not a security audit. Institutional privacy, DART/DPIA and ICT approval, production authentication, operational monitoring and cloud deployment remain future work.

The project demonstrates practical design and verification choices, not production readiness.
