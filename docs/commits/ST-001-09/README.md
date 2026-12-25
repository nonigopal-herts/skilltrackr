# ST-001-09 — Module Explorer frontend

## 1. Purpose

Expose the existing educational module REST API through a usable React interface for learners and educators. Keep the dissertation's profile, course recommendations, course directory and path-planning routes intact. The catalogue is synthetic and mock Canvas only; no real student records or institutional authentication are included.

## 2. User workflow

Open SkillTrackr → Module Explorer or /modules directly. Browse the available published modules, enter a natural-language query, select keyword, semantic or hybrid search, and set a result limit. Example queries populate an actual request rather than displaying hard-coded results. Filter displayed modules by difficulty without reranking or misrepresenting total catalogue size. Select a module to see its learning outcomes, prerequisites, skills, current source documents and revision numbers.

Hybrid results show RRF score and separate lexical/semantic ranks; keyword results show keyword score; semantic results show cosine similarity. Card rank is the original ranking position even after a local filter. The source excerpt is the actual API response, not generated content. A missing excerpt is labelled explicitly. No score is displayed as a probability or certainty measure.

When the model is down, the UI shows the returned error and offers an explicit keyword-only retry. It does not silently fall back or relabel the results. Browse and keyword modes do not require inference.

## 3. Implementation and files

- frontend/src/main.jsx: public navigation link and route, mobile navigation wrapping, separate Module Explorer API base.
- frontend/src/pages/ModuleExplorer.jsx: accessible React form, result list, asynchronous request states, detail panel, raw retrieval scores and evidence.
- frontend/src/pages/moduleExplorer.css: responsive two-column desktop/one-column mobile layout, focus indicators, readable evidence and error states.
- frontend/src/lib/moduleExplorer.js: REST client, request validation, response sanity checks, cancellation support, formatting and source URL validation.
- frontend/vite.config.js: same-origin /api/modules dev/preview proxy to the local Express backend, exact Codespace forwarded host when known. Other routes retain their existing API configuration.
- frontend/tests/moduleExplorer.test.js: eight Node tests covering HTTP contract, modes, validation, cancellation, error, detail identity, filtering, formatting and URL safety.
- frontend/scripts/run_module_explorer_demo.sh: orchestrates the existing DB, native local model service, native Express backend and Vite. It checks ports before starting, waits for readiness, and cleans up only processes it starts.
- frontend/scripts/verify_module_proxy.py: HTTP smoke tests through Vite's actual same-origin proxy, plus explicit offline-model fallback verification.

## 4. Verification commands

### 4.1 Apply the patch and install frontend dependencies

    (cd frontend && npm install --no-package-lock --no-audit --no-fund)

No additional npm packages were introduced. The original frontend manifest is unchanged. Prerequisites: existing ST-001-08 native backend dependencies, PostgreSQL catalogue, model virtual environment and cache.

### 4.2 Unit tests and build

    (cd frontend && node --test tests/moduleExplorer.test.js && npm run build)

Authoring-environment results: 8/8 isolated JavaScript tests passed; Vite config syntax and shell script syntax passed. The authoring environment does not have the React/Vite dependencies installed, so the actual production build must be independently verified in Codespace. Full application regression testing is pending.

### 4.3 Real same-origin integration test

    bash frontend/scripts/run_module_explorer_demo.sh --verify

Expected: Vite route and transformed React module, same-origin catalogue and source detail, three real retrieval modes, then model-offline keyword success and explicit hybrid 503. The test starts temporary processes and stops the embedding service deliberately only after initial tests; its exit handler stops the remaining processes. This is an HTTP integration check, not browser rendering or assistive-technology testing. No permanent change to seeded documents, embeddings or cloud infrastructure.

### 4.4 Start interactive demo

    bash frontend/scripts/run_module_explorer_demo.sh

Open port 5173 in the Codespace Ports panel with Private visibility, and add /modules to its forwarded URL if necessary. The script prints the exact expected URL when Codespace variables are present. Keep port 8002 unforwarded. Ctrl+C stops the model, backend and frontend this command started (not the existing database). If ports are busy, stop the prior services yourself before retrying. On failure, inspect local logs without sharing credentials or unrelated personal data.

### 4.5 Browser acceptance checklist (pending)

- At mobile (around 390px) and desktop widths, confirm navigation wraps, search controls fit and evidence text does not overflow horizontally.
- Browse → search in all three modes → apply/clear a difficulty filter → open and close details → expand a current source document.
- Verify empty results, invalid query feedback and retry. A network/model error should not display stale results as a new successful response.
- With keyboard, Tab through links, inputs and buttons; use arrow keys for the native radio group and Enter/Space for buttons; open a module and confirm focus reaches the details heading; close and confirm focus returns to the selected result.
- Confirm source link text announces a new tab, rank meaning is clear, and screen reader announces result status and errors.
- Verify browser console and network panel; ensure no public model port or paid API calls.

WCAG conformance, automated cross-browser rendering tests, real student testing and full application regression are not claimed by this commit.

## 5. Security, accessibility and limitations

- React renders content as text, not injected HTML. Only HTTP(S) source links without embedded credentials can be opened; links opening another tab use noopener/noreferrer and explicit labelling.
- Explicit field labels, native controls, semantic landmarks/headings, keyboard focus outlines, live result updates, error alerts and an accessible detail focus return. Search and detail requests use AbortController to avoid stale response overwrites; aborting the browser request does not necessarily cancel model computation.
- Only Module Explorer uses the new same-origin path. The native backend and private forwarded port are the supported local demonstration workflow. If using Docker Compose frontend later, configure MODULE_API_PROXY_TARGET to the internal backend and a separately reachable model; the old Compose workflow is not claimed verified.
- Result browsing caps at 50; the difficulty filter operates on currently returned items, not the whole database. No sort other than existing API order. Semantic scores are not calibrated confidence. RRF weights and retrieval quality require evaluation.
- Development demo only, with synthetic content. Existing legacy feature claims, identity/security configuration, dependency audit and cloud deployment are outside this commit.

## 6. Git lifecycle

    git add frontend/src/main.jsx frontend/vite.config.js frontend/src/pages/ModuleExplorer.jsx frontend/src/pages/moduleExplorer.css frontend/src/lib/moduleExplorer.js frontend/tests/moduleExplorer.test.js frontend/scripts/run_module_explorer_demo.sh frontend/scripts/verify_module_proxy.py docs/commits/ST-001-09/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-09): add accessible module explorer interface"
    git push
    git log -1 --oneline

Stage only these files, not local installer scripts or npm dependencies. Roll back with git revert after checking any dependent commits; no database rollback is needed.

## 7. Interview preparation

**How do you make AI search explainable?** Show the retrieval method, original rank, raw result scores and the actual source document revision/excerpt. Do not imply that a high score validates the learning advice.

**Why use a same-origin proxy?** The browser on a phone cannot reach the Codespace's localhost API. Vite forwards the dedicated API path server-side, avoiding cross-origin issues in this native dev workflow.

**How do you handle model downtime?** Keep catalogue and lexical mode available, return a labelled 503 for inference-dependent requests, and let the learner explicitly retry keyword search. No fake fallback.

**How do you test inclusive design?** Use native labelled controls, visible keyboard focus, descriptive headings, responsive reflow and explicit status/error messages. Then verify with keyboard, assistive technologies and users before making any WCAG claim.

**How would you improve the UI with educators?** Use representative learning tasks and qualitative feedback, measure whether learners can locate suitable modules and confirm the evidence, evaluate search rankings on labelled cases, and iterate based on findings.

## 8. Actual Codespace verification — 25 December 2026

- Frontend integration: Passed.
- Keyword, semantic and hybrid searches: Passed.
- Model-offline handling: Passed.
- Desktop browser screenshot: Reviewed.
- Mobile and keyboard accessibility verification: Pending.
