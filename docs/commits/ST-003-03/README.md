# ST-003-03 — Real RAG output evaluation

## 1. Purpose

Evaluate the previously frozen eight educational RAG cases against the
actual local Express RAG API and quantised LLM. Distinguish behaviour,
structural citation integrity, expected-source alignment and human-reviewed
semantic quality. Avoid treating a matching answer status, citation validity,
or a technical error as proof of factual correctness.

## 2. Files

- `evaluation/rag_metrics.py`: independent response/diagnostics validation,
  actual document and chunk identity checks, quote verification, behaviour
  classification, expected-source metrics, summary and pending review records.
- `evaluation/run_rag.py`: one real sequential request per labelled case,
  live corpus and model readiness checks, source fingerprinting and report.
- `evaluation/scripts/export_rag_chunks.sql`: read-only current synthetic/mock
  chunk IDs, indexes and exact excerpts for independent citation checks.
- `evaluation/scripts/run_rag_evaluation.sh`: test, start owned local services,
  snapshot before/after and publish the actual report without overwriting.
- `evaluation/tests/test_rag_evaluation.py`: ten unit tests using reconstructed
  seed fixture data and illustrative model payloads (not actual RAG scores).

## 3. What is evaluated

### 3.1 Answer/abstention behaviour

The five labelled answerable cases expect answered; three unsupported cases
expect insufficient_evidence, including one real module-scope mismatch.
Expected cases use the frozen labels from ST-003-01. Scope is resolved from
the actual current module UUID; the evaluated question is not edited.

One request per case; no automatic retry, prompt tweaking, threshold tuning
or selecting only favourable responses. The report includes every outcome:

- Answered: checked structured claims and citations.
- Insufficient evidence: explicit no-answer from the pipeline/model.
- Validation rejected: HTTP 502 invalid evidence, model response or model
  output; no unvalidated draft retained.
- Technical error: service unavailability, timeout, network failure or
  other HTTP error; not counted as successful abstention.
- Invalid response: an apparently successful HTTP payload fails independent
  validation; its unverified answer text is not retained.

Status-match rate includes all eight cases; unexpected answers, false
abstentions and errors are counted separately. An answered status on an
answerable case is not an assessment of answer correctness.

### 3.2 Independent structural citation checks

For each returned answer, the evaluator checks:
1. Bounded claims/citations, review warning and actual diagnostics.
2. Module UUID, code, title and source-system identity.
3. Current document UUID, source key, revision and content digest.
4. Actual chunk UUID, document association, index and exact excerpt against a
   second read-only database snapshot.
5. Every claim references a known citation, and its normalized quotation occurs
   in the cited chunk. Scoped questions cannot cite other modules.

The chunk snapshot must match the pinned current document bodies and chunk
counts. A stable chunk-content fingerprint is recorded. The actual snapshot
(including identities) is compared before/after, and transient snapshots are
not committed.

### 3.3 Expected evidence alignment

Compare cited document identities to the labelled relevant document set.
Compute expected-source precision and recall, plus the fraction of labelled
quotation anchors present in cited excerpts. Report macro values only for
answerable cases that produce independently verified answers, and the count
of answerable cases (out of all five) citing at least one expected document.
These are traceability/evidence-selection measurements, not claim entailment.

### 3.4 Semantic evaluation

For every answered case, retain the checked actual claims and excerpts, the
reference answer, labelled evidence and rubric criteria for review. Human
review status is pending; correctness, groundedness and individual rubric
judgments are null. They will be assessed separately, rather than assigning
a hallucination rate or treating structural quotation presence as correctness.
No real academic or institutional approval is implied.

## 4. Run the benchmark

From the repository root:
```bash
bash ST-003-03-local.sh
bash evaluation/scripts/run_rag_evaluation.sh
```
Requires prior database, embeddings and local LLM setup. Existing model
assets are reused; no download, external paid inference or deployment.
Ports 4000, 8002 and 8010 must be idle.

The script:
1. Runs ten new unit tests and checks local service availability.
2. Starts DB, MiniLM, verified local llama.cpp/Qwen model and backend.
3. Verifies frozen catalogue plus actual current chunk identities.
4. Makes eight real sequential API requests with per-case progress.
   Generation can take tens of seconds per question (or longer).
5. Records observed outcomes, status matches, citation checks, expected source
   alignment, actual token counts, latency, model config, dataset/corpus/chunk
   fingerprints and code hashes.
6. Requires unchanged catalogue/chunk snapshots before publishing the report.
7. Stops only owned processes; database remains available.

Expected final line:
`ST-003-03: real RAG evaluation run completed (inspect observed outcomes; human review pending)`

This means all eight cases were measured and recorded, not that all cases
matched or that semantic quality passed.

Actual report: `evaluation/reports/rag-v1.json`.
Repeat without overwriting evidence:
```bash
bash evaluation/scripts/run_rag_evaluation.sh rag-run2.json
```

## 5. Verification and caveats

Author-side: ten unit tests passed; syntax, whitespace and clean-patch checks
passed. Fixtures are only test inputs, not actual benchmark answers. Actual
Codespace RAG outcomes and model timings pending.

The dataset is small and manually authored, with known sanity-check queries.
Source labels may be incomplete. Model determinism is not guaranteed.
This is a local warm-model run, not a production capacity benchmark or a
claim of educational effectiveness. Citation checks show traceability, not
semantic support. No student records are accessed and no raw rejected model
drafts are saved. No database changes, paid services or deployment.

## 6. Git workflow and rollback

After the actual run, append the observed summary to this README and commit
the implementation plus verified actual report (including mismatches):
```bash
git add evaluation/rag_metrics.py evaluation/run_rag.py evaluation/scripts/export_rag_chunks.sql evaluation/scripts/run_rag_evaluation.sh evaluation/tests/test_rag_evaluation.py evaluation/reports/rag-v1.json docs/commits/ST-003-03/README.md
git diff --cached --check
git commit -m "feat(ST-003-03): evaluate real RAG outputs and citation integrity"
git push
git log -1 --oneline
```
Do not commit raw temporary corpus snapshots, logs, model binaries or
installer scripts. Use git revert for an isolated published rollback.

## 7. Technical learning / interview questions

- Why not score the model's own prose as correct because it sounds plausible?
  Correctness and groundedness require comparing claims against the actual
  trusted source and expected rubric; presentation is not proof.
- Why compare citations to PostgreSQL independently? The evaluator must verify
  an actual stored chunk and document revision, not trust a generated ID.
- What if the model refuses a supported question? It is a false abstention,
  not technical success on educational quality.
- Why record a validation rejection separately? The safeguard prevented a
  draft from being released, but it did not supply the desired answer.
- Why include all outcomes? Avoid cherry-picking favourable examples and make
  regression comparisons transparent.

## 8. Actual Codespace verification — 26 December 2026

- Unit tests: 10/10 passed.
- Expected behaviour: 8/8 matched.
- Answerable cases answered: 5/5.
- Unsupported cases abstained: 3/3.
- Independent citation checks: 5/5.
- Expected document matches: 5/5.
- Unexpected answers and false abstentions: 0.
- Technical errors: 0.
- Actual token usage: 2,918.
- Mean latency: 9,101 ms across all eight cases.
- Corpus and chunk identities unchanged: Passed.
- Semantic correctness and groundedness: Human review pending.
- Paid services used: None.
