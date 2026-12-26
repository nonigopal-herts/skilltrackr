# ST-002-06 — RAG Learning Assistant browser acceptance

## 1. Purpose

Verify the real educational RAG workflow from browser interaction through
Vite, Express, the embedding model, PostgreSQL and the quantised LLM.
ST-002-05 already verified the client unit tests, production build and HTTP
proxy. This checkpoint adds browser-level evidence rather than unnecessarily
repeating those checks.

## 2. Files

- `frontend/tests/ragAssistant.browser.cjs`: real Chromium test suite, using
  the previously installed Playwright tooling outside the repository.
- `frontend/scripts/run_module_explorer_demo.sh`: new --rag-acceptance mode.
  Existing modes retain their earlier behaviour.
- `docs/rag-assistant/README.md`: local demo instructions, architecture,
  walkthrough, verification and prototype boundaries.

## 3. Test coverage

Online desktop (1440 px):
- Real application route, document title, accessible question/scope controls.
- Empty and oversized questions are rejected in the UI without API requests.
- Keyboard submission, loading status and disabled controls during inference.
- Actual generated answer through the same-origin API; real response fields
  are compared with visible citations, quotations, document identity and
  timing/token diagnostics, rather than hardcoding the model's generated text.
- Keyboard citation navigation, result heading focus, source-detail disclosure.
- Actual out-of-domain abstention before generation; old claims disappear.

Online mobile (393 px, reduced motion):
- Actual Module Explorer link carries the selected module UUID to the assistant.
- Verify real request body uses that UUID and returned citations stay scoped.
  A valid model abstention is explicitly accepted but reported as abstention,
  not proof of a scoped generated answer.
- Mobile horizontal overflow checks for both form and result.
- Reduced-motion preference removes progress animation.
- An unavailable module scope cannot silently expand to the full catalogue.

Local service outages:
- Stop only the LLM process started by this run; browser sees genuine 503
  and explicit model-offline error, no claims/sources, and can return to input.
- Out-of-domain abstention continues without LLM.
- Stop only the embedding process started by this run; browser sees genuine
  embedding-unavailable 503. Independent Module Explorer keyword search works.
- Page errors are asserted empty; screenshots saved outside Git.

## 4. Commands

Apply patch:
```bash
bash ST-002-06-local.sh
```
This performs a parent/branch/clean-tracked-worktree check and git apply.
No deployment, DB operation, commit or push is performed.

Run real acceptance:
```bash
bash frontend/scripts/run_module_explorer_demo.sh --rag-acceptance
```
The runner needs ports 4000, 5173, 8002 and 8010 idle. It reuses model assets,
the existing database and prior installed browser tooling. If tooling is
missing, only then run:
```bash
bash frontend/scripts/install_module_browser_tests.sh
```

The runner starts owned native services, waits for readiness, executes the
online browser suite, stops only its LLM, executes the LLM-outage suite, then
stops its embedding service and executes the embedding-outage suite. It
cleans up owned processes without deleting database state.

Expected final line:
`ST-002-06: real RAG browser acceptance checks passed`

Artifacts:
`~/.cache/skilltrackr-browser-tests/artifacts/rag-assistant/`
Contains the actual synthetic-data desktop/mobile and outage screenshots.
Interactively use `bash frontend/scripts/run_module_explorer_demo.sh --rag`.

## 5. Verification and limitations

Author-side: JavaScript syntax, shell syntax and clean-patch application
checked. The author environment does not have the running Codespace model,
database or prior installed Playwright browser tooling. Real browser
acceptance is pending execution in the user's Codespace.
No fabricated screenshots, model responses or evaluation scores.

This is behavioural acceptance of the tested examples, not a formal security,
privacy or WCAG compliance audit. A successful desktop generation is not
proof of general answer quality or semantic entailment. Actual educational
evaluation and academic review remain future work. No new dependencies,
database migrations, paid service or cloud deployment.

## 6. Git workflow and rollback

After actual acceptance succeeds, append the observed verification results:
```bash
git add frontend/tests/ragAssistant.browser.cjs frontend/scripts/run_module_explorer_demo.sh docs/rag-assistant/README.md docs/commits/ST-002-06/README.md
git diff --cached --check
git commit -m "test(ST-002-06): add real RAG browser acceptance suite"
git push
git log -1 --oneline
```
Keep installer scripts, browser artifacts and generated dist out of Git.
For a published isolated change, git revert restores previous behaviour.
No schema rollback is required.

## 7. Learning and interview discussion

- API versus browser tests: the API verifies server contract; actual browser
  acceptance verifies the complete user journey, focus, rendering and proxy.
- Why observe real HTTP responses? It checks the actual model-backed outputs
  and scopes without assuming model text is deterministic across contexts.
- Why separate outage from abstention? Technical unavailability is not the
  same as a supported quality decision to withhold an answer.
- Why reduce motion and test small viewport? To make the UI usable for a
  wider audience, including keyboard users; formal accessibility review is
  still needed.
- Why only kill owned processes? Respect the developer environment and avoid
  disrupting unrelated services. The database remains available for later work.

## 8. Actual Codespace verification — 26 December 2026

- All desktop and mobile browser acceptance checks: Passed.
- Real scoped RAG answer: Passed.
- Citation navigation and keyboard focus: Passed.
- Response time: 18,575 ms.
- Abstention and service outage handling: Passed.
- Browser screenshots: Generated.
- Paid services used: None.
