# ST-007-01 — Technical Learning Dataset v2

## Purpose

Make the demo questions familiar to a software developer without replacing
the original frozen benchmark or inventing source contents. The current
published synthetic catalogue already includes SQL, REST APIs, application
security, accessibility, machine learning, embeddings, RAG, evaluation and
data privacy. Labels are manually chosen from those existing sources.

## Scope

- `evaluation/datasets/skilltrackr-technical-v2.json`: version 2.0.0,
  same dataset identity and exact catalogue manifest as v1.
- 24 technical retrieval queries, 21 positive and three no-match queries.
- Eight technical RAG queries, five labelled answerable and three
  unsupported (two missing topics and one deliberately incorrect scope).
- The same SQL question is asked in the correct database module and in
  an unrelated accessibility module to check scope independently.
- Unsupported examples: Rust ownership, BGP routing and, for retrieval,
  Kubernetes/Helm. These are intentionally not taught by the corpus.
- Module Explorer, Learning Assistant and Canvas dashboard include
  developer-friendly example queries. Canvas examples refer to existing
  imported page text; the mock fixture is unchanged.
- Benchmark shell runners accept an optional dataset path, preserve their
  existing v1 default, refuse report overwrites, and start the embedding
  and generation services sequentially.

The corpus, old reports, old evaluation snapshot and review decisions
remain unchanged. The Evaluation Lab and Human Review continue to show
their historical v1 evidence until actual v2 reports and review inputs
have been generated and verified.

## Test

```bash
bash evaluation/scripts/verify_technical_dataset.sh
```

Checks reference labels against reconstructed and actual PostgreSQL
source documents. Builds the new UI. No model evaluation is performed
by this verification command.

## Subsequent real benchmarks

```bash
bash evaluation/scripts/run_retrieval_evaluation.sh retrieval-technical-v2.json evaluation/datasets/skilltrackr-technical-v2.json
bash evaluation/scripts/run_rag_evaluation.sh rag-technical-v2.json evaluation/datasets/skilltrackr-technical-v2.json
```

These are separate real measurements, not invented expected outcomes.
Keep all outcomes including missed matches, unsupported answers and
validation failures. Do not directly compare v1 and v2 scores as if the
question sets were identical. The small author-labelled corpus is not
an independent academic or held-out evaluation.

Actual Codespace verification: pending.

## Actual Codespace verification

- Technical dataset validation: Passed.
- Existing v1 corpus integrity: Passed.
- Exact source quotations: Passed.
- Frontend production build: Passed.
