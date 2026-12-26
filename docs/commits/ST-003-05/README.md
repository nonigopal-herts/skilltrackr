# ST-003-05 — Interactive AI Evaluation Lab

## Purpose

Present actual, reproducible retrieval and RAG evaluation findings in a
read-only educational dashboard. A developer, educator or interviewer can
inspect what worked, where evidence was weak, and the limitations of the
benchmark. This is a snapshot of measured results, not a live evaluation
service or a claim of real-world accuracy.

## Implementation

- New React route: `/evaluation`; accessible from the main navigation.
- Compares keyword, semantic and hybrid retrieval at K=1, 3, 5 and 10.
- Shows precision, recall, MRR, hit rate, mean latency and separate no-match
  return rate. Search/category/method filters allow inspection of every
  labelled query and its stored rankings.
- Shows RAG status matching, structural citation integrity, unsupported
  abstention, time and observed token usage, not an invented accuracy score.
- Separately presents the AI-assisted preliminary semantic quality review.
  Inspect each generated claim, selected quote, full excerpt, reference
  answer, criterion decision and rationale. Human review remains pending.
- Includes report identity, SHA-256 hashes and run identifiers. The generated
  deterministic snapshot contains only the saved synthetic evaluation data;
  request IDs and internal document IDs are excluded.
- Native radio controls, labelled filters, details/summary, meaningful text
  alongside colour and bars, keyboard focus indication and mobile reflow.
  Full browser accessibility/interaction acceptance remains a separate step.

## Provenance and reproducibility

Original report files are unchanged. The dashboard exporter verifies dataset
and corpus identity, frozen retrieval labels, rankings and recomputed retrieval
metrics, RAG summary, source scope, review binding and recomputed semantic
quality summary. The snapshot is a derivative of these files, not fresh
inference and not independent verification of all claims in the run.

```bash
python3 -B -m evaluation.build_dashboard --check
```

For an explicitly updated compatible evaluation and review, regenerate with
`python3 -B -m evaluation.build_dashboard`, then inspect the changed snapshot.
A changed RAG run requires a new bound review; the exporter does not silently
substitute mock values or mark human review complete.

## Verification

```bash
bash frontend/scripts/verify_evaluation_dashboard.sh
```

Runs Python regression checks, a deterministic source comparison, Node
frontend logic tests and the existing Vite production build.
No database, embedding model, local LLM, paid service or cloud deployment is
required. Existing installed frontend dependencies are used.

## Interactive demonstration

From the repository root:

```bash
cd frontend
npm run dev -- --host 0.0.0.0
```

Open the private forwarded port 5173 in Codespaces and navigate to
`/evaluation`. A second running Vite server is unnecessary. Dashboard metrics
come from the snapshot bundled with the frontend and continue working when the
backend or model is offline. Other application routes keep their existing
service requirements.

Suggested interview demonstration:

1. Compare methods at K=1 and K=5 and inspect a no-match case.
2. Explain why 100% recall on this limited test set does not establish
   production quality, and why semantic/hybrid search returns irrelevant
   results for some no-match queries.
3. Switch to RAG & semantic quality, open RAG-005 and compare the question,
   claim, quotation, full excerpt and rubric. Explain the gap between
   structurally valid citations and semantic support.
4. Inspect report provenance. State that the review is AI-assisted and human
   confirmation remains pending.

## Limitations and next step

The dataset is small, synthetic and not representative of production or all
students. This interface does not launch evaluation jobs, modify reports or
approve generated content. A further browser acceptance suite should exercise
real rendering, keyboard, mobile reflow, filtering and offline operation.

## Actual Codespace verification

- Python tests: 8/8 passed.
- Frontend tests: 6/6 passed.
- Report snapshot verification: Passed.
- Production build: Passed.
- Browser acceptance: Pending.
