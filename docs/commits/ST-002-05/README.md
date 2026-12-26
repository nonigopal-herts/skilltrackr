# ST-002-05 — Interactive RAG Learning Assistant

## 1. Purpose

Expose the previously verified ST-002-04 API as a learning-oriented interactive
React interface. Learners can ask questions within the synthetic catalogue,
select a module, inspect each quote and source passage, understand abstention,
and review limited operational diagnostics. Existing Module Explorer remains
usable without starting the language model.

## 2. What changed and why

- `frontend/src/pages/RagAssistant.jsx`: /assistant route with a question form,
  scope selection (all modules or a single published module), sample questions,
  loading and retry states, answer claims with citation anchors, source identity,
  abstention and explicit failure states, and expandable diagnostics.
- `frontend/src/pages/ragAssistant.css`: responsive layout, existing teal/slate
  palette, visible focus, readable controls and reduced-motion progress indicator.
- `frontend/src/lib/ragAssistant.js`: bounded input, same-origin POST, structured
  response and citation consistency checks, typed request errors, abort handling.
- `frontend/src/main.jsx`: navigation and route wiring.
- `frontend/src/pages/ModuleExplorer.jsx`: link to ask about the selected module
  using the module UUID in the URL. An invalid/unavailable selected module must
  be explicitly changed; scope never silently broadens.
- `frontend/vite.config.js`: /api/rag proxy to the existing native backend;
  original /api/modules and legacy API configuration retained.
- `frontend/scripts/run_module_explorer_demo.sh`: added --rag and --rag-verify
  modes; only starts the LLM for those modes, checks port availability, retains
  previous --verify and --acceptance behaviour, stops owned processes.
- `frontend/scripts/verify_rag_proxy.py`: Vite route/source smoke checks and
  reuse of the ST-002-04 real API checks through the frontend origin.
- `frontend/tests/ragAssistant.test.js`: six Node tests for input, transport,
  request scope, citation integrity, abstention and errors.

## 3. Data flow

Question and optional module UUID -> same-origin Vite proxy -> Express RAG API
-> embedding -> scoped hybrid retrieval -> context -> local quantised LLM
-> server-side citation validation -> frontend contract validation -> display
only checked claims and source quotations, or explicit no-answer state.

The browser displays the actual model alias, elapsed timings and token counts
returned by the API; it does not calculate artificial confidence or quality
scores. Generation may take tens of seconds or longer on the two-core Codespace.
One active UI request is allowed. The 240-second client timeout does not cancel
server-side inference, and retrying is never automatic.

## 4. Implementation and verification commands

From the repository root:
```bash
bash ST-002-05-local.sh
bash frontend/scripts/run_module_explorer_demo.sh --rag-verify
```

The installer checks the exact parent and branch, verifies/applies the patch,
and does not start services or operate on the database.

The verification mode:
1. Runs six client unit tests and the production frontend build.
2. Checks ports 4000, 8002, 8010 and 5173; never kills unrelated services.
3. Starts the existing healthy local database, MiniLM, local LLM, backend and
   Vite. The LLM uses the already downloaded verified model.
4. Checks /assistant and the transformed React module, then real HTTP request
   validation, an actual generated answer, quotations, abstention and timing
   through the frontend proxy.
5. Stops only the temporary LLM and checks explicit 503 and no-model abstention.
6. Stops owned local processes on exit; DB remains running.

Expected final line:
`ST-002-05: real RAG frontend proxy checks passed`

To use the UI interactively:
```bash
bash frontend/scripts/run_module_explorer_demo.sh --rag
```
Open the printed /assistant link on private forwarded port 5173. Try the first
sample question, inspect citation and diagnostics; try the second for
insufficient evidence. Ctrl+C stops the local demo. Do not forward services
on ports 4000, 8002, or 8010 publicly.

## 5. Accessibility, reliability and safety

- Native labels, keyboard controls, responsive layout, visible focus, a live
  status region, error announcements, reduced-motion respect, and result
  heading focus on completion.
- Client checks response consistency and source scope, but server validation
  remains authoritative. React renders source text as escaped text, not HTML.
- No browser model credentials, raw system prompts, or raw model output.
  The interface does not persist questions or responses in localStorage.
- Clear synthetic-data notice and human-review warning. No real student
  records, institutional approval or GDPR compliance claim.
- Citation identity/quote presence does not establish factual correctness or
  claim entailment. Relevance thresholds are heuristic; an evaluation module
  and actual human review are still required.
- No new npm/Python dependencies, paid service, cloud deployment or DB migration.
- This is a private local prototype; not a formal accessibility/security audit.
  Browser acceptance including mobile layout and keyboard interaction belongs
  to ST-002-06. Existing Vite production build is not a deployed reverse proxy.

## 6. Verification evidence

Author-side: 6/6 client unit tests passed (Node 24), shell and Python syntax
checks and git patch checks passed. The author environment does not contain the
frontend dependencies or the running local database/models. Actual Vite build,
same-origin proxy integration and browser rendering are pending verification
in the user's Codespace.

## 7. Commit and rollback

After actual verification, append observed results to this README and stage
only the intended files:
```bash
git add frontend/src/main.jsx frontend/src/pages/ModuleExplorer.jsx frontend/src/pages/RagAssistant.jsx frontend/src/pages/ragAssistant.css frontend/src/lib/ragAssistant.js frontend/vite.config.js frontend/scripts/run_module_explorer_demo.sh frontend/scripts/verify_rag_proxy.py frontend/tests/ragAssistant.test.js docs/commits/ST-002-05/README.md
git diff --cached --check
git commit -m "feat(ST-002-05): add interactive cited learning assistant"
git push
git log -1 --oneline
```
The generated dist folder and local installer scripts are not committed.
For rollback after publication, use git revert on the isolated commit and
verify existing Module Explorer routes. There are no DB schema changes.

## 8. Technical learning and interview questions

- Why same-origin proxy? A forwarded Codespace URL must not call the learner's
  localhost; the development proxy forwards requests to the native backend.
- Why separate model failure from abstention? System unavailability is a
  technical failure; insufficient evidence is a deliberate quality outcome.
- Why show quotations and identifiers? A learner or academic can identify the
  exact document revision and passage used for the answer.
- Why validate the response in the browser too? Avoid rendering malformed or
  inconsistent results; it is defence in depth, not a substitute for backend
  authorisation or validation.
- Why present a human review warning? Structural citation checks alone cannot
  prove educational correctness; evaluation and academic judgment are needed.
- Why no automatic retry? Local inference is costly in CPU time and may still
  be running after a browser timeout.

## 9. Actual Codespace verification — 26 December 2026

- Client unit tests: 6/6 passed.
- Frontend build: Passed.
- Real frontend proxy integration: Passed.
- Citation validation and abstention: Passed.
- Response time: 18,015 ms.
- Model outage handling: Passed.
- Browser acceptance: Pending ST-002-06.
- Paid services used: None.
