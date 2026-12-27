# ST-005-02 — Canvas mock content synchronisation and staging

## Purpose

Synchronise the real local HTTP mock snapshot into the existing educational
archive schema. Preserve provenance, reconcile changes and maintain the
frozen evaluation corpus. No actual Canvas data, credentials or learners
are involved.

## Storage design

- The existing learning_modules and module_documents tables hold the
  imported content under source_system=canvas_mock. Every imported module
  remains unpublished, so the existing public Module Explorer, RAG
  assistant and frozen evaluation dataset do not silently change.
- canvas_mock_module_meta retains Canvas course/module identity, course
  name and current presence. canvas_mock_stage exposes the staged inventory
  and current/total document revision counts.
- canvas_mock_sync_runs records each successful synchronisation's content
  fingerprint, source statistics and reconciliation counters. Repeated
  synchronisation creates a run record but no duplicate learning content.
- The Python importer fetches the real local mock HTTP endpoints, verifies
  the snapshot schema, source IDs, document text/hash, scope, counts and
  content fingerprint. The bounded JSON is base64 encoded, then passed to
  a single PostgreSQL function rather than interpolating source text in SQL.
- The database serialises syncs with an advisory lock, reconciles an entire
  snapshot in one transaction, creates new document revisions when content,
  title or source path changes, and retires missing content without deleting
  it. No overwrite of previous page text. Failed transactions do not
  produce success records.
- Full refresh only, not an incremental delta. Empty or invalid snapshots
  are refused. If a mock module has already been published, sync refuses
  rather than changing an approved item unexpectedly.

## Verification

```bash
bash backend/scripts/test_canvas_staging.sh
```

Runs five Python tests, migrates the database, imports the actual synthetic
snapshot twice and executes rollback-only DB revision/retirement/reappearance
checks. It verifies that all staged imports remain unpublished and reruns
the existing frozen evaluation dataset check. The expected normal snapshot
is four staged modules and six current documents. Repeated unchanged content
should yield zero created, updated, revised or retired records.

The expected old benchmark is still 15 published modules, 30 documents and
33 embedded chunks. Staged mock documents are intentionally not indexed by
the public search/embedding pipeline.

To synchronise alone after migration:

```bash
bash backend/scripts/sync_canvas_mock.sh
```

The script starts the loopback mock in-process on an ephemeral port, fetches
it over HTTP, stops the mock and applies the validated snapshot. No real
Canvas token, separate model, paid service or cloud deployment is required.

## Limitations

This is a staged synthetic archive, not a production institutional
integration. The sync success history is not a tamper-proof audit. Live
Canvas publication, authorization, institutional data handling, sync
schedules and production error recovery/monitoring would require separate
approved workflows. Next step exposes a read-only staging dashboard; no
automatic publication is added.

## Actual Codespace verification

- Staging synchronisation: Passed.
- Idempotency and revision history: Passed.
- Retirement and rollback: Passed.
- Frozen benchmark isolation: Passed.
- Published corpus: 15 modules, 30 documents, 33 embedded chunks.
- Original corpus fingerprint: Unchanged.
