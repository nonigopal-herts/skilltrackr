# ST-003-01 — Versioned educational evaluation dataset

## 1. Purpose

Establish explicit relevance and answer-quality expectations before running
benchmarks. This is the foundation of ST-003 (AI Evaluation Lab). Test labels
are derived by inspecting the existing synthetic educational catalogue, not
by asking the evaluated generator for the answers or selecting observed
rankings after a benchmark. The underlying dataset is small and manually
labelled by the author; academic review and an independent held-out dataset
would be required for stronger external validity.

## 2. Files and data design

- `evaluation/datasets/skilltrackr-v1.json`: version 1.0.0 of the frozen
  benchmark, including rationale for every label and pinned catalogue manifest.
- `evaluation/validate_dataset.py`: schema, label and live-corpus validation,
  without third-party dependencies.
- `evaluation/scripts/export_catalogue.sql`: read-only export of published
  synthetic/mock module metadata, current document bodies/hashes and chunk
  readiness. No student records, private profiles, CVs or prompts.
- `evaluation/scripts/verify_dataset.sh`: unit tests then actual catalogue check.
- `evaluation/tests/test_dataset.py`: ten tests, using a reconstruction of the
  existing canonical SQL seed; no test results fabricated.

### 2.1 Retrieval benchmark

24 queries: 21 positive cases covering all 15 modules and 3 no-match cases.
Categories include exact terms, natural paraphrases, cross-topic questions,
exact module codes, and unrelated/out-of-domain requests. Each positive case
has an explicit set of judged relevant module codes, allowing multiple
relevant modules for cross-topic queries.

These are binary author-defined relevance judgments (not exhaustive expert
assessments or numerical confidence). A later runner will compute Precision@K,
Recall@K, MRR and optionally Hit@K over positive cases. No-match cases need a
separate analysis of returned results; recall and reciprocal rank are not
meaningful when there are no relevant documents. Do not convert no-match
cases into a misleading zero or perfect recall score.

### 2.2 RAG benchmark

8 cases: 5 answerable and 3 expected insufficient-evidence responses.
Case types: global answerable, scoped answerable, unsupported, and deliberate
scope mismatch. Each answerable case supplies a reference answer, checklist
of semantic criteria and exact quotations from stable document identities
(module code and source key). Unsupported cases have no invented answer or
citation. Previously demonstrated RAG and Neptune questions are explicitly
included as sanity checks, so this is not an independent held-out evaluation.

Example: ST104 asks whether an automated accessibility scan alone proves full
accessibility. The reference expects the limitation and manual keyboard/screen
reader review, grounded in the actual ST104 guide.

Later evaluation must distinguish:
- expected versus observed answer/abstention;
- structural citation/quote validity versus supporting source relevance;
- actual answer correctness/claim entailment (human-reviewed rubric);
- technical errors versus educational abstention.

No quality metrics or evaluated scores are produced in this commit.

## 3. Reproducibility

The corpus manifest pins each module's code, source system and SHA-256 of
canonical title/description metadata; each current document is pinned by code,
source key, source system, revision and exact body SHA-256. Random database
UUIDs and row order do not change the fingerprint. The validator confirms
current document hashes, module ownership, every expected quotation and that
all documents have embedded chunks using the established MiniLM model.

The export counts current eligible chunks and embeddings but does not hash
individual vector values or guarantee embedding quality. Future benchmark
runs should also record model/version, retrieval settings, code commit,
dataset SHA-256 and observed corpus fingerprint.

A changed module/document, retired revision or additional mock Canvas content
invalidates the frozen corpus check. Do not silently adjust labels after
seeing results. Version the dataset and rerun comparisons on a consistent
corpus; an expanded Canvas catalogue needs an explicitly new benchmark.

## 4. Apply and verify

From repository root:
```bash
bash ST-003-01-local.sh
bash evaluation/scripts/verify_dataset.sh
```
The installer requires the verified parent and branch and applies a patch
without committing or operating the DB.

The verification script:
1. Runs ten standard-library unit tests.
2. Ensures the existing DB is running and healthy.
3. Executes a read-only transaction via psql, returning catalogue JSON directly
   to the validator. No raw student data is queried, no model generation,
   migration, mutation or paid API is needed.
4. Verifies the live 15-module/30-document corpus and its embedded chunks,
   exact quoted evidence and frozen labels. Expected seeded chunk count is 33.

Expected final line:
`ST-003-01: real evaluation dataset and catalogue checks passed`

Optional structure-only check (does not check live corpus):
```bash
python3 -B -m evaluation.validate_dataset
```

## 5. Author-side verification and limitations

Ten unit tests passed. The independently reconstructed seed text matched all
30 pinned document hashes and all labelled quotations; this is not a live
PostgreSQL test. Shell/Python syntax and whitespace/patch checks passed.
Actual Codespace catalogue verification is pending. No retrieval/LLM quality
scores, human subject-expert reviews or formal readiness claims are made.
All content is synthetic; no deployment or paid service.

## 6. Git workflow and rollback

After actual verification, append results to this README and stage:
```bash
git add evaluation/__init__.py evaluation/datasets/skilltrackr-v1.json evaluation/validate_dataset.py evaluation/scripts/export_catalogue.sql evaluation/scripts/verify_dataset.sh evaluation/tests/test_dataset.py docs/commits/ST-003-01/README.md
git diff --cached --check
git commit -m "feat(ST-003-01): add versioned educational evaluation dataset"
git push
git log -1 --oneline
```
Keep local installer scripts and generated outputs out of Git. An isolated
published change can be reversed with git revert; no database migration exists.

## 7. Technical learning / interview discussion

- Why use labels before running the benchmark? Reduce post hoc selection and
  make comparison transparent and repeatable. This is still a small,
  author-labelled dataset, so independent subject-expert validation matters.
- Why retain hard negatives and scoped cases? To evaluate withholding an answer
  when support is absent and preserving the user-selected evidence boundary.
- Why pin source revisions and hashes? To detect changed educational materials
  without accidentally comparing retrieval quality on different corpora.
- Why not use a model's own output as ground truth? It could repeat its own
  mistakes; independent sources and subject-expert review provide stronger
  evidence.
- Why separate citation validation from correctness? Exact quote presence
  demonstrates traceability, not whether the quote supports every factual
  claim. Human review and educational evaluation remain necessary.

## 8. Actual Codespace verification — 26 December 2026

- Unit tests: 10/10 passed.
- Retrieval cases: 24.
- RAG cases: 8.
- Live corpus: 15 modules, 30 documents, 33 embedded chunks.
- Dataset integrity, document hashes and exact quotations: Passed.
- Corpus fingerprint verification: Passed.
- Paid services used: None.
