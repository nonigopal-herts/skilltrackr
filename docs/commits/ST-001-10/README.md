# ST-001-10 — Module Explorer integration and acceptance

## 1. Purpose

Consolidate previously separate verification steps into a repeatable local acceptance run and test the real React interface with a browser, not just HTTP responses. This is the final integration checkpoint for the first educational extension, not an assertion that all SkillTrackr V2 roadmap features or university production requirements have been met.

## 2. Acceptance coverage

| Layer | Check | Evidence required |
| --- | --- | --- |
| Python | Chunking, embedding validation, search SQL generation, local embedding HTTP adapter | All unit tests pass |
| Express | API query validation, parameterised SQL, model-vector checks, catalogue scope | All service tests pass |
| Frontend | Client contract, mode handling, filtering, cancellation, escaping/link safety | All JavaScript tests and frontend production build pass |
| PostgreSQL | Schema, synthetic seed, chunk continuity, vector constraints, keyword, semantic and RRF retrieval | Seven existing SQL regression scripts pass; fixture changes roll back |
| HTTP end-to-end | Native model/backend, Vite proxy and current document detail, all three real search modes | ST-001-09 proxy pass |
| Desktop browser | Navigation, keyboard Tab/focus and native radio arrows, actual searches, rankings, evidence, local filter, detail/source expansion and close focus return, invalid and empty states | Chromium test PASS lines |
| Mobile browser | Emulated 393 × 852 viewport, catalogue/results/detail horizontal reflow, real UI interactions, focus return | Chromium test PASS line |
| Model outage | Catalogue and keyword available; hybrid explicit 503; UI offers and performs labelled keyword retry | HTTP and browser outage checks pass |

The automated suite uses the existing 15-module synthetic fixture and checks deterministic behaviour. It does not re-seed or regenerate embeddings. The SQL regression transaction checks may insert temporary test data, then roll back. No personal data is needed.

## 3. Implementation

- ops/scripts/verify_module_explorer.sh: runs all existing Python, backend and frontend unit tests, production frontend build, seven PostgreSQL checks and native app integration.
- frontend/scripts/install_module_browser_tests.sh: opt-in isolated Playwright 1.56.1 and its matching Chromium headless shell installation in the user's local cache. No project dependency or lockfile change. Requires npm/browser download connectivity and at least 1 GiB free at the start. System browser libraries are not automatically installed.
- frontend/tests/moduleExplorer.browser.cjs: real headless browser assertions and desktop/mobile screenshots. Tests run only against the local application and do not navigate to external sources.
- frontend/scripts/run_module_explorer_demo.sh: adds --acceptance mode; retains --verify and ordinary interactive demo behaviour. Browser online checks run with the existing model, then the script stops only its own embedding process to check graceful degradation. Cleanup stops the processes it started.
- docs/module-explorer/README.md: portfolio overview, architecture, run instructions and honest scope.

## 4. Commands and verification

### 4.1 Prepare browser testing tools (one time)

Stop any interactive demo first (Ctrl+C in the demo terminal) so ports 4000, 8002 and 5173 are free. Then:

    bash frontend/scripts/install_module_browser_tests.sh

Expected: Browser test tooling: READY. Installs free development tools outside the repo; downloads a headless Chromium shell, not the full browser. If runtime libraries are missing, review the exact error before installing system packages. No paid inference, cloud service or deployment.

### 4.2 Run consolidated acceptance

    bash ops/scripts/verify_module_explorer.sh

Expected: all Python tests, backend service unit tests, frontend tests and Vite production bundle; seven SQL regression notices; HTTP proxy and actual browser checks; final ST-001-10 success message. Commands use fail-fast shell semantics. The local database remains running after the script and existing persistent seeded records are retained.

For a concise log:

    (set -o pipefail; bash ops/scripts/verify_module_explorer.sh 2>&1 | tee /tmp/ST-001-10.log)
    tail -n 25 /tmp/ST-001-10.log

For HTTP-only verification when browser tooling is unavailable:

    bash ops/scripts/verify_module_explorer.sh --verify

The latter prints that browser checks were skipped; do not mark full browser acceptance as passed.

### 4.3 Screenshots

On a successful online browser run the test saves desktop-details.png, mobile-results.png and mobile-details.png to:

    $HOME/.cache/skilltrackr-browser-tests/artifacts/

These contain only demo catalogue interaction. They are kept outside Git. View them for visual review; automated overflow checks do not establish visual correctness of every element.

### 4.4 Current results

Prior Codespace checkpoints confirmed the schema, synthetic seed, 33 chunks, local embeddings, individual retrieval functions, actual API, Vite proxy and explicit model-offline HTTP behaviour. A desktop screenshot of the new interface was reviewed in ST-001-09. Authoring environment for this commit verified patch application, JavaScript syntax and Bash syntax. The new consolidated run and actual Chromium browser checks remain pending until the Codespace output is received.

## 5. Security, accessibility and operational limits

- Browser tooling is isolated from application dependencies and pinned. It uses a local synthetic service only. It has not undergone a separate dependency vulnerability audit.
- Unit tests, model outage test, explicit fallback and source-scope checks demonstrate controllable failure handling. They do not establish production security or GDPR compliance.
- Chromium mobile viewport emulation does not establish iPhone Safari compatibility. Keyboard smoke checks cover a focused flow, not every navigation path or assistive technology. Manual screen-reader, zoom, contrast audit and real-user testing remain outstanding. Do not claim WCAG compliance.
- Actual module retrieval quality has not been evaluated against a held-out labelled relevance dataset. The next feature work can add grounded answer generation and an evaluation lab.
- Frontend production bundling is verified by the suite; backend service execution uses the original ts-node transpile-only workflow, not a full TypeScript build. Legacy routes, production operation and cloud deployment are not acceptance requirements for this synthetic module.

## 6. Git lifecycle

    git add frontend/scripts/run_module_explorer_demo.sh frontend/scripts/install_module_browser_tests.sh frontend/tests/moduleExplorer.browser.cjs ops/scripts/verify_module_explorer.sh docs/module-explorer/README.md docs/commits/ST-001-10/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "test(ST-001-10): add module explorer acceptance suite"
    git push
    git log -1 --oneline

Stage only the listed files; local installers, caches, screenshots and run logs are not committed. Use git revert for rollback after checking dependent changes. Reverting this test-only feature does not require a database rollback.

## 7. Interview preparation

**How do you know the search works across layers?** Verify input validation and transformation individually, query semantics and evidence integrity in PostgreSQL, and actual HTTP calls and browser interactions against the model-backed service. Re-run after future changes.

**What did you test for inclusive design?** Native keyboard operation, focus visibility, detail focus management and mobile horizontal reflow. Explain the remaining manual screen-reader and user testing rather than overclaiming WCAG certification.

**How do you test AI-system failure?** Shut down only the temporary local model service under test. Verify keyword search remains available, hybrid fails explicitly rather than fabricating a result, and the UI offers a labelled fallback the user chooses.

**What evidence should a portfolio include?** Actual test records, screenshots, architecture, clear source scope and known limitations, plus a discussion of the trade-offs between local CPU inference, small-corpus exact retrieval and institutional deployment.

## 8. Actual Codespace verification — 25 December 2026

- Python, backend and frontend unit tests: Passed.
- Frontend production build: Passed.
- Seven SQL regression suites: Passed.
- Real HTTP integration: Passed.
- Desktop and mobile Chromium acceptance: Passed.
- Keyboard navigation and focus checks: Passed.
- Model outage and explicit keyword fallback: Passed.
- Missing Chromium system dependencies installed.
- Manual screen-reader and real-user testing: Pending.
- Paid services: None.
