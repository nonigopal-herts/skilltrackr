# ST-005-03 — Canvas Integration Dashboard

## Purpose

Provide a usable, read-only view of the local mock LMS content archive.
Show where content came from, how it was synchronised, what changed and
why the imported pages remain outside the published learning catalogue.

## REST API and interface

- GET /api/canvas/overview returns actual staged inventory and up to 20
  successful run records, including content fingerprints, transport counts
  and reconciliation statistics.
- GET /api/canvas/modules?q=...&status=present searches staged module/course
  metadata and page text with a bound parameter; supports present, retired
  and all records. Limits query length and result count (50).
- GET /api/canvas/modules/:id displays actual source identifiers and up to
  100 document revisions including current status, extracted plain text,
  relative source API path and document hash.
- All read routes exclude published mock modules and have no write or
  publication endpoints. The current interface is synthetic-only.
- New React route `/canvas` with real run summary, run history, search,
  status filter, source and revision inspection, loading/empty/error states
  and refresh. Labelled controls, native disclosures, focus outlines and
  responsive layout. Browser acceptance is the next step.

No hardcoded dashboard result metrics are used. The API reads the staged
records and run audit from PostgreSQL. Content is displayed as text, not
rendered LMS HTML.

## Verification

```bash
bash frontend/scripts/run_canvas_demo.sh --verify
```

Requires ST-005-02's initial successful sync and existing frontend/backend
packages. Runs four backend service tests, three frontend logic tests, the
production build and real same-origin HTTP tests against the backend.
Checks source counts, six page hashes, page-content search, invalid filters,
missing records, no write endpoint and the unchanged 15-module public
catalogue. The proxy tests expect the baseline mock fixture, with any
revision/retirement regression fixtures rolled back as in ST-005-02.

## Demonstration

```bash
bash frontend/scripts/run_canvas_demo.sh
```

Open the private Codespace forwarded port 5173 at `/canvas`. The backend
and database provide the stored source pages; no model or mock server is
needed to browse. To re-sync, in another terminal run:

```bash
bash backend/scripts/sync_canvas_mock.sh
```

Click **Refresh staging**. An unchanged snapshot should create a successful
run record with zero content changes, not duplicate modules or pages.
Existing Module Explorer and RAG routes have their own service dependencies.

## Limitations

This is a local Canvas-shaped REST mock integration using synthetic content,
not live Canvas, LTI 1.3 or institutional authorization. The staging read UI
is deliberately read-only and intended for private local demonstration.
Publication and real LMS access would require approved institutional
permissions, authentication/privacy review and a controlled re-evaluation
strategy. No student data, cloud deployment or paid service is required.

## Actual Codespace verification

- Canvas staging REST API: Passed.
- Sync history and content search: Passed.
- Document hashes and source identity: Passed.
- Public catalogue isolation: Passed.
- Frontend proxy and production build: Passed.
