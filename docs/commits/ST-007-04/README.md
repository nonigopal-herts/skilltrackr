# ST-007-04 — Technical evaluation dashboard

## Purpose

Make the technical benchmark the default inside the AI Evaluation Lab while
keeping the original v1 results inspectable. Both datasets are real frozen
evaluation runs on the same synthetic source corpus, not a controlled
before-and-after study. No report, question label, metric or review decision
is changed in this step.

## Implementation

- Select Technical questions (v2.0.0) or Original benchmark (v1.0.0).
- Each selection uses its own verified retrieval/RAG/semantic review snapshot
  with matching run IDs, dataset hash, corpus hash and report paths.
- Switching datasets resets case searches/filters, ranking cutoff and open
  case/provenance panels; it retains the selected evaluation view.
- The v1 snapshot remains byte-for-byte unchanged. The exporter supports
  explicit v2 generation and validation; the original CLI default stays v1.
- Technical metrics include 100% hybrid Recall@5, 100% no-match return rate
  at K=5 for semantic/hybrid, 8/8 RAG status matches, 4/5 met rubrics and 0/5
  selected-quotation support. All are limited to this small test set.
- Preliminary AI-assisted judgments remain clearly marked as human review
  pending. The Human Review queue is integrated separately in the next step.

## Verification

From the repo root:

```bash
bash frontend/scripts/run_evaluation_acceptance.sh
```

The runner checks both immutable report sets, executes Python and Node tests,
builds the frontend and runs real Chromium checks on the Vite preview.
It exercises the default technical dataset, v1/v2 switching with state reset,
saved metrics, source evidence, exact report identities and mobile reflow.
No database, local model, external request, paid service or cloud deployment
is required. The expected UI is the actual rendered project, not a mock API.

To verify or explicitly regenerate only the technical snapshot:

```bash
python3 -B -m evaluation.build_dashboard --dataset-version 2.0.0 --check
# Regeneration (only if intentional)
python3 -B -m evaluation.build_dashboard --dataset-version 2.0.0
```

Actual Codespace verification: pending.

## Actual Codespace verification

- Both dataset snapshots: Passed.
- Dataset switching and state reset: Passed.
- Unique React component keys: Fixed.
- Desktop and mobile browser acceptance: Passed.
- External requests and browser errors: Zero.
