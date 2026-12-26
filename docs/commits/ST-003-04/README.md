# ST-003-04 — Semantic quality review of actual RAG answers

## Purpose

ST-003-03 verified the observed response states, independently checked citation
identity and confirmed that quoted text exists in a returned source. These are
necessary integrity checks, not proof of factual correctness, answer completeness
or semantic support. This step reviews the exact saved outputs without rerunning
the model, changing the original report or inventing results.

## Evidence and review method

- Frozen evaluation dataset v1.0.0 and actual RAG report from ST-003-03.
- Source evaluation run: 6846fdf6-faa5-4e1a-af77-899e6b988e67.
- Each of five answered cases is reviewed against every labelled rubric criterion.
- Each of seven generated claims is assessed against its complete retrieved
  excerpt and selected quotation separately. Responsiveness to the question is
  recorded too.
- The three correctly abstained cases remain behaviour results in the original
  RAG evaluation. They are not included in semantic answer-quality denominators.
- The review is an **AI-assisted preliminary assessment**, not human or
  independent academic validation. Every decision has an explicit rationale.

The validator binds the decisions to the exact original report SHA-256, run ID
and dataset SHA-256, checks consistent case labels, requires complete review
coverage and rejects contradictory support decisions. The summary is written
as a separate report; output files cannot be overwritten automatically.

## Preliminary observations

| Metric | Observation |
| --- | ---: |
| Response-status matches (ST-003-03) | 8/8 |
| Structurally valid answered payloads (ST-003-03) | 5/5 |
| Fully met answer rubrics | 1/5 |
| Partially met answer rubrics | 3/5 |
| Not met answer rubrics | 1/5 |
| Rubric criteria met | 5/11 |
| Claims fully supported by their complete retrieved excerpt | 6/7 |
| Claims partially supported by their complete retrieved excerpt | 1/7 |
| Claims fully supported by their selected quotation | 1/7 |

A quotation can be an exact substring of the source but fail to support the
claim. The preliminary review also identifies incomplete answers (notably
RAG-005, where the right document was retrieved but the requested
approve/edit/reject decisions were omitted). RAG-003 and RAG-004 address the
literal question but omit a broader frozen rubric criterion. These distinctions
matter when interpreting a strict rubric-completeness score.

The small synthetic test set is not representative of all learners or documents.
The observations do not estimate production accuracy. Neither the quality
review nor its structural validation substitutes for a subject expert's
judgment. Do not present preliminary scores as human-reviewed accuracy.

## Run verification in the Codespace

From the repository root:

```bash
bash evaluation/scripts/verify_quality_review.sh
```

This runs focused regression tests and creates
`evaluation/reports/rag-v1-quality.json` from the already saved report and
review draft. It needs only Python's standard library; no model inference,
database, network or paid service. If the output already exists, inspect it
rather than overwriting it. To repeat validation without writing another
report, run `python3 -B -m evaluation.review_rag`.

## Human review (optional, deliberately separate)

Inspect each exact question, criterion, claim, selected quotation and excerpt:

```bash
python3 -B -m evaluation.review_rag --show
```

A reviewer can edit a separate copy of the draft, retaining its origin and
source identity:

```bash
cp evaluation/reviews/rag-v1-assisted.json evaluation/reviews/rag-v1-human-draft.json
```

After actually evaluating and if necessary correcting every decision and
rationale in that copy, the reviewer may explicitly self-attest:

```bash
python3 -B -m evaluation.review_rag \
  --review evaluation/reviews/rag-v1-human-draft.json \
  --output evaluation/reports/rag-v1-human-quality.json \
  --confirm-human --reviewer "Your name"
```

The interactive process requires the reviewer to type a specific confirmation
phrase. This records a self-attestation, not independently verified reviewer
identity or academic approval. Do not confirm without personal review.

## Follow-up

Present retrieval, RAG behaviour and semantic support as separate measures in
the evaluation dashboard. Use the findings to improve answer selection and
evidence extraction. Retain the baseline so a later rerun can be compared.

## Actual Codespace verification

- Unit tests: 9/9 passed.
- Answers reviewed: 5.
- Claims reviewed: 7.
- Fully satisfied rubrics: 1/5.
- Rubric criteria met: 5/11.
- Excerpt support: 6/7.
- Quotation support: 1/7.
- Human review: Pending.
