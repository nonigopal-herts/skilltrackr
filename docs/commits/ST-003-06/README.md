# ST-003-06 — Evaluation Dashboard Browser Acceptance

## Purpose

Complete browser-level acceptance of the read-only AI Evaluation Lab. Unit
tests check data and pure functions; browser acceptance checks real production
rendering and interaction. The route now also sets and restores a meaningful
document title.

## Test coverage

- Main navigation and direct route loading against the Vite production bundle.
- All four ranking cutoffs across all three methods; displayed metrics are
  compared with the verified real snapshot, not stubbed values.
- Query/category/method filtering, empty state, relevant rankings and the
  no-match distinction (unsupported cases have no labelled relevant modules).
- Native keyboard radio navigation and visible focus; disclosure activation
  with Enter.
- Exact saved RAG claims, selected quotations, complete source excerpts and
  review rationales, including source identity, rubric completeness and
  unsupported question abstention.
- Preliminary AI-assisted review labels remain visible; no human approval
  or independent academic validation is inferred.
- Report provenance and run hashes.
- Mobile 393px and 320px reflow, including expanded long source passages and
  hashes.
- No uncaught page errors and zero backend, model or off-origin requests:
  the browser aborts any such attempt and the test fails if one occurs.
  This verifies the dashboard requires no services, without stopping any
  services the user may already be running.

## Run

```bash
bash frontend/scripts/run_evaluation_acceptance.sh
```

The runner reuses the Chromium/Playwright installation from ST-001-10 and
ST-002-06. It first checks the real snapshot, runs Python and Node tests,
and builds the frontend. It starts only Vite preview on loopback port 4173,
separate from the normal demo port 5173. It refuses a port conflict rather
than killing an unrelated process, and stops its own preview on exit.

No database, embedding service, LLM, paid service or cloud deployment is
started. No mock API responses are used.

If Playwright is missing, use the existing
`bash frontend/scripts/install_module_browser_tests.sh` setup.

Successful runs save viewport screenshots under
`~/.cache/skilltrackr-browser-tests/artifacts/evaluation-dashboard/`.
Failure screenshots and preview logs aid diagnosis. Screenshots and build
artifacts are not committed.

## Limitations

Designed to verify the saved synthetic results in desktop and mobile
Chromium. It is not an exhaustive WCAG audit, screen-reader test, production
monitoring test or academic evaluation. The RAG semantic review remains
AI-assisted and human review pending. Actual Codespace browser acceptance
must pass before declaring this step complete.

## Actual Codespace verification

- Production build: Passed.
- Accessible dropdown labels: Fixed and verified.
- Desktop browser acceptance: Passed.
- Keyboard navigation: Passed.
- Mobile 393px and 320px reflow: Passed.
- Report integrity and provenance: Passed.
- Backend/model/external requests: Zero.
- Browser JavaScript errors: Zero.
