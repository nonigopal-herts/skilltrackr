# ST-005-04 — Canvas mock staging browser acceptance

## Purpose

Complete the fifth educational portfolio module with automated browser
acceptance against the actual local REST backend and PostgreSQL staging
data. Verify the production React build rather than relying only on unit
tests or successful HTTP responses.

## Run

From the repository root, with the previous synthetic catalogue, Canvas
mock sync and installed browser test tooling:

```bash
bash frontend/scripts/run_canvas_acceptance.sh
```

The runner checks ports 4000 and 4173, runs existing focused backend and
frontend tests, builds the frontend, starts the existing database and
owned local backend/preview processes. It stops only its own processes.
No LMS credentials, model service or paid API is required. Do not run
another sync concurrently: the test deliberately checks stable snapshots.

## Acceptance criteria

- Real overview: two courses, four present modules, six documents and
  six revisions; actual successful sync history and stored content hashes.
- Search by extracted page content, present/retired/all status control,
  empty results, clearing a search and absence of stale module details.
- Keyboard activation of module and document disclosures; exact extracted
  plain text, revision, source API path, source identity and content hash.
- Simulated browser transport interruption (requests aborted locally,
  not a real backend incident); explicit error states and actual recovery.
- Production desktop and 393px/320px mobile reflow with expanded evidence.
- Browser permits only same-origin read requests to Canvas endpoints
  (plus static assets); no model, external service or mutating requests.
- Independent before/after API snapshots confirm unchanged staging,
  successful sync runs and fifteen published synthetic modules; Canvas
  staging UUIDs are not available through the public module detail API.

Screenshots are written outside tracked project files to
`~/.cache/skilltrackr-browser-tests/artifacts/canvas-dashboard/`.

## Boundaries

This is a local Canvas-shaped mock, not a connected institutional Canvas
installation, live student integration or LTI launch. Tests require the
baseline fixture from ST-005-02. The existing SQL tests cover revision and
retirement transitions; the browser checks the current baseline and
empty retired-view behavior, not every possible revision state.
The browser interruption is intentionally simulated, and keyboard/reflow
checks do not constitute a WCAG conformance audit. A passing suite does not
establish production security, GDPR compliance or real educational impact.

Actual Codespace verification is pending until the user executes the suite.

## Actual Codespace verification

- Desktop navigation and real sync history: Passed.
- Search, filters and empty states: Passed.
- Keyboard interaction and source verification: Passed.
- Simulated network failure and recovery: Passed.
- Mobile 393px and 320px reflow: Passed.
- Staging and published catalogue isolation: Passed.
