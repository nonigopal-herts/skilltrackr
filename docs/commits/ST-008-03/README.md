# ST-008-03 — Actual paired quotation quality assessment

## Method

Compare the two **executed** technical v2 runs, not a fabricated result or
offline replay. The dataset, corpus, chunk snapshot, model configuration,
generation/retrieval source identities and scoped questions match.
All eight observed statuses match between runs. The five generated claim
texts, citation IDs, and complete cited evidence are identical. All five
selected quotations changed following ST-008-01.

The same author-labelled rubric and claim-level review method is applied to
the new run. These are explicit AI-assisted preliminary judgments, not
independent or human-confirmed validation. The earlier run and review
remain unchanged.

| Measure | Baseline | Refined |
| --- | ---: | ---: |
| Expected status matches | 8/8 | 8/8 |
| Unsupported abstentions | 3/3 | 3/3 |
| Structural citation integrity | 5/5 | 5/5 |
| Fully met answer rubrics | 4/5 | 4/5 |
| Criteria met | 10/11 | 10/11 |
| Full excerpt-supported claims | 5/5 | 5/5 |
| Fully supporting quotations | 0/5 | 4/5 |
| Partially supporting quotations | 0/5 | 1/5 |
| Actual total observed tokens | 2545 | 2545 |
| Mean latency (all 8 requests) | 6874.293 ms | 7078.364 ms |

The first question's new quote supports inspecting cited passages but does
not establish how to find relevant passages. It is conservatively marked
partially supportive; the answer still misses the retrieval mechanism.
The other four quotes directly support the unchanged SQL, REST API,
server-side ownership and approve/edit/reject claims.

The measured preliminary full quotation-support rate rose by **80 percentage
points**, while answer completeness did not change. There is no additional
observed model-token use. The approximately 204 ms measured mean latency
difference is not a stable performance estimate for a single small run.

## Verification

```bash
bash evaluation/scripts/verify_quote_comparison.sh
```

The command runs old and new review regressions, generates a separate bound
quality report for the refined run, generates a paired comparison with
exact input SHA-256 hashes and run identities, and checks the result.
The comparator rejects mixed datasets, models, sources, changed claims,
tampered semantic review results and silent overwrites.
No database writes, model inference, paid service or deployment.

The dashboard and previously imported review queue remain explicitly
historical until the refined comparison is integrated. No automatic
human approval, independent academic evaluation or student learning
outcome is claimed. This is a small development dataset used to identify
and address the issue, not a blind or held-out test.

Actual Codespace verification: pending.
