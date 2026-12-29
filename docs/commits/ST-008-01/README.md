# ST-008-01 — Claim-aligned citation quotation refinement

## Motivation

The frozen technical v2 evaluation found 5/5 claims supported by the full
cited excerpts but 0/5 supported by the model's selected quotations in
the preliminary AI-assisted review. The original decoder only offers up to
three quote options per excerpt, so later relevant sentences may be absent.

## Implementation

- Leave the retrieval method, context, local model, generation parameters
  and model prompt unchanged. Validate the original draft first, including
  all existing citation, source and safety boundaries. Invalid drafts fail
  closed; a fabricated quote is never repaired into a valid response.
- For each validated claim, consider all sentence-like spans and adjacent
  sentence pairs within its already-cited excerpt (12–320 characters).
  Every candidate is an exact contiguous source substring after existing
  whitespace normalization. No cross-source search or generated quotation.
- Rank by lexical overlap with the claim, using unique content terms,
  minimal English plural normalization, and harmonic mean of lexical
  coverage and precision. Keep the original if there are fewer than two
  additional matching terms, candidate coverage is below 35%, or lexical
  alignment does not improve. Conservative explicit negation/numeric guards
  reject some obvious mismatches. These are initial heuristics, not calibrated.
- Revalidate any refined answer against the same context. Claim text,
  citation identity, source scope, model abstention and human-review flags
  remain unchanged. Explain server-side lexical refinement in the assistant UI.
- Extend evaluation provenance to include the selector and safety source
  hashes. No historical reports, snapshots, original review answers or
  human decisions are modified.

## Verification

```bash
bash backend/scripts/test_rag_security.sh
```

Covers quote selection from later sentences, budget and substring invariants,
adjacent spans, weak/ambiguous matching, explicit polarity and numeric guards,
unchanged original on insufficient improvement, malformed output refusal and
existing safety boundaries. An author-side development replay of the frozen
five v2 answers selected more lexically aligned quotes in all five; this
does not measure independent accuracy or a new model run. All 34 backend
unit/regression tests passed locally; actual Codespace verification pending.

After passing the regression suite, rerun the existing exact v2 dataset:

```bash
bash evaluation/scripts/run_rag_evaluation.sh rag-technical-v2-quote-refined.json evaluation/datasets/skilltrackr-technical-v2.json
```

The new report has a new run ID and source hashes. Keep the original baseline
and every observed outcome. Compare behaviour, citation integrity, response
time and token usage; semantic quote support needs a new explicit preliminary
review and later human confirmation. The evaluation dashboard still shows its
labelled historical baseline until a new report and review are integrated.

## Limitations

Lexical alignment can miss paraphrases, misunderstand negation and select
text with matching words but incorrect semantics. Sentence splitting is
heuristic and chunk boundaries may cut sentences. The method does not
validate facts, completeness, entailment, learning outcomes or institutional
approval. The existing human-led workflow remains necessary.
No additional model call, paid service, deployment, data mutation or migration.
