# ST-008-04 — Interactive quotation refinement comparison

## Purpose

Show the actual before/after technical RAG quality results in the existing
AI Evaluation Lab without rewriting the historical runs, answers or decisions.

## Implementation

- Technical dataset v2 now offers a third view, **Quotation improvement**.
  The original v1 and technical baseline retrieval/RAG views stay intact.
  Selecting v1 while viewing the comparison returns to its RAG quality view.
- The comparison snapshot is generated only after the saved paired report
  is verified against both frozen runs, dataset, review files and source
  fingerprints. The source comparison report's SHA-256 is included.
- Display fully supporting quotation rates (0/5 versus 4/5), the partial
  case, unchanged rubric outcomes, structural citation and response behaviour,
  actual model tokens, and measured mean request latency.
- Inspect each identical claim, before/after exact quotations, the full
  unchanged excerpt and the explicit review rationales. Filter by case,
  question, module or refined quotation judgment.
- Inspect both run identities, code commits, report hashes and dataset/corpus
  provenance. Label the findings preliminary AI-assisted, human review
  pending, without claiming independent validation.
- Native labels, radio controls, disclosure controls and responsive evidence
  columns. No backend, database, model or network requests required at runtime.

## Verify

```bash
bash frontend/scripts/run_evaluation_acceptance.sh
```

This verifies all saved snapshots, Python and Node tests, production build,
existing dual-dataset views and actual Chromium interaction with the paired
comparison. Desktop and 393px/320px mobile checks include exact quotations,
filtering, keyboard navigation, provenance, dataset isolation and no external
requests or page errors. No new inference or human review decisions occur.

To explicitly regenerate the derivative UI snapshot only:

```bash
python3 -B -m evaluation.build_quote_comparison_dashboard
python3 -B -m evaluation.build_quote_comparison_dashboard --check
```

## Limitations

The paired development-set run measures improvement in selected quotation
support, not overall answer accuracy or actual learning effectiveness.
The unchanged first answer remains incomplete; one quotation is partially
supported. The five outputs are not an independent held-out evaluation.
The Human Review queue retains its original v1/v2 run records and decisions.
Refined results are presented here as a separate, AI-assisted comparison,
not automatically imported or approved as human-reviewed answers.

Actual Codespace verification: pending.
