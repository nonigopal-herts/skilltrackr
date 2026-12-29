# ST-007-05 — Versioned technical human review queue

## Purpose

Expose the five actual answered technical RAG cases for a human reviewer to
evaluate. The saved AI-assisted preliminary review found full-excerpt support
for all five claims but no fully supporting selected quotation. The human can
approve, edit with an exact frozen source quotation, or reject with rationale.
This is not automatic approval or publication.

## Design and scope

- Reuse the existing immutable review tables without a schema change.
  Each item's identity is its run ID and case ID; dataset SHA-256 is already
  persisted. The same case ID under another run remains a distinct item.
- The importer validates both frozen report/review/dataset identities before
  emitting one safe base64 payload. Repeated import checks exact original
  content with no changes to recorded decisions; it never creates decisions.
  No abstained case is imported.
- Python CLI accepts `--dataset-version 1.0.0|2.0.0|all` (v1 default);
  the shell importer defaults to both versions. The existing demo launcher
  therefore imports both real report sets.
- Authenticated list endpoint accepts optional `dataset` (exact lowercase
  SHA-256 digest) together with the existing status filter. Both are bound SQL
  parameters; omitted dataset preserves the original all-datasets behaviour.
  Invalid and repeated filters are refused. This is filtering, not a separate
  access-control boundary: authorised reviewers can inspect either version.
- Human Review defaults to Technical questions v2.0.0. Original benchmark
  v1.0.0 is independently selectable. A version switch clears selected item,
  unsaved edits, status filter (resets to pending), notices and stale requests.
  List and detail responses are checked against the expected dataset.
- Each decision remains terminal for its original UUID. Switching while a
  request is in flight cannot display that old version's result in the new
  queue. The frozen evaluation metrics and preliminary reviews are unchanged.

## Verification

```bash
bash frontend/scripts/run_review_acceptance.sh
bash backend/scripts/test_review_queue.sh
```

First command creates a disposable database, imports both report sets twice,
and tests real authenticated browser workflows, version switching, reference
evidence, edit/approve/reject, stale-tab conflict, revocation and mobile reflow.
Only test decisions are made in that disposable database, which is removed.
The second command imports both verified frozen sets into the local demo
database (five new technical cases, idempotent), exercises authorised REST
filtering and rollback-only test decisions. Existing genuine decisions remain
immutable. No AI inference, paid service or deployment is required.

To use the private demo after verification:

```bash
bash frontend/scripts/run_review_demo.sh
```

The bundled portfolio launcher continues to work with the imported queue.
Use the existing local reviewer permission procedure. All new records are
pending unless a person explicitly records a decision. No independent academic
validation or real institutional authentication is claimed.

Actual Codespace verification: pending.

## Actual Codespace verification

- Both datasets imported: 10 review items.
- Repeated import: Zero duplicates.
- Dataset isolation and authorization: Passed.
- Decision workflow and original preservation: Passed.
- Test fixture rollback: Successful.
