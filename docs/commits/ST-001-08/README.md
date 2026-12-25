# ST-001-08 — Module Explorer REST API

## 1. Purpose

Expose the educational catalogue and the three verified retrieval strategies to the forthcoming React interface without changing the original recommendation engine. Reuse the pinned local embedding model and existing PostgreSQL functions. No paid service or cloud deployment is required.

## 2. API contract

All responses are JSON. Routes are read-only in terms of catalogue data. The POST search route receives a body rather than exposing query text in URLs.

| Method and path | Request | Response |
| --- | --- | --- |
| GET /api/modules | Optional limit=1–50, default 50 | {limit, count, items}; ordered published module summaries with learning outcomes, skills and prerequisites |
| GET /api/modules/:id | UUID | One published module, including only current source documents with IDs, titles, revision, source URL and body |
| POST /api/modules/search | {query: string, mode: keyword/semantic/hybrid, limit: 1–50}; defaults hybrid and 10 | {mode, limit, count, items}; ranked modules with scores, ranks and retrieved evidence |

Search results retain the database fields module_id, module_code, title, description, difficulty, duration_minutes, skills, source_system, document_id, document_revision, chunk_id, excerpt. Add document_title and source_url via an evidence join. All three score fields and both rank fields are present; unsupported values are null. PostgreSQL bigint ranks are converted into JSON numbers. The score is a retrieval measure, not a probability. Missing evidence remains null.

Error responses are {code,error}: invalid input 400, unknown module 404, model input refused 422, local embedding service unavailable or invalid output 503, database or unexpected failure 500. The API never silently switches search mode. Browser clients can explicitly retry keyword mode. A 30-second request timeout bounds Node's wait for embedding inference, not the duration of the underlying model operation.

## 3. Architecture and implementation

- backend/src/services/moduleExplorer.ts: validated requests, bound SQL parameters, fixed search function dispatch, local HTTP embedding client and module detail retrieval.
- backend/src/routes/moduleExplorer.ts and server.ts: Express route adapter and registration.
- parsing/module_embedding_server.py: lightweight loopback-only HTTP service; a single long-lived, CPU-only pinned MiniLM model (same model and revision as ST-001-04), serial inference. It reuses the existing embedding validation and does not import the original resume parsing service or change its environment.
- Tests: five service unit tests, three HTTP sidecar tests with a fake encoder, real API integration script.
- Native development helper: reads database credentials from the currently running Compose container without printing them, URL-encodes them and runs the existing Express server via ts-node. PostgreSQL remains in Docker; the model remains in the existing host Python virtual environment. It creates local upload/profile directories outside the repository, and generates a temporary development JWT secret if not configured. Restarting without a persistent secret invalidates existing demo login tokens.
- Root .gitignore: exclude dependency/build/cache files and local environment configuration without removing any previously tracked files.

The original Compose definition and parsing container are unchanged. For new Module Explorer work, use the native development workflow below; the default Compose backend has no access to the host loopback model listener. The original resume parser requires its own service and is not tested here.

## 4. Commands and verification

### 4.1 Install original backend dependencies locally

    (cd backend && npm install --no-package-lock --no-audit --no-fund)

No additional npm package is introduced. This follows the existing package manifest; a lockfile and full dependency audit are separate tasks. Can take time if dependencies were not previously installed.

### 4.2 Focused tests

    (cd backend && node -r ts-node/register/transpile-only --test tests/module_explorer_service.test.cjs)
    python3 -B -m unittest discover -s parsing/tests -p test_module_embedding_server.py -v

Authoring environment: 5/5 Node tests with native TypeScript stripping (Node 24), 3/3 Python HTTP tests passed. No actual model or database required. Codespace Node test uses the existing ts-node dependency to support Node 20+.

### 4.3 Real integration

    docker compose up -d --wait db
    bash backend/scripts/test_module_explorer_api.sh

Expected: catalogue/detail, three search modes and validation/404/bound-input checks pass, followed by ST-001-08 notice. This starts temporary native model/backend processes, waits for readiness, sends real HTTP requests and terminates only the processes it started. It refuses to start if ports 4000 or 8002 are already occupied. On failure it prints tails of local logs; inspect logs before sharing sensitive diagnostics. Requires existing synthetic seed, embeddings, migrations and cached model. No seed or remote push is performed.

### 4.4 Start for frontend development

Terminal A (from repository root):

    "$HOME/.venvs/skilltrackr-embeddings/bin/python" -B -m parsing.module_embedding_server

Terminal B (from repository root):

    bash backend/scripts/run_module_explorer_backend.sh

The existing Express backend listens on port 4000. Keep Codespace forwarded ports private, and do not forward 8002. The model service binds only 127.0.0.1. The catalogue can be read without inference; keyword mode remains usable if the model is stopped, while semantic and hybrid return a labelled 503.

### 4.5 Verification status

Authoring-environment focused tests and shell syntax checks passed. Actual model-backed API, full backend startup and existing feature regression testing require Codespace verification. Full TypeScript build, dependency audit and deployment are not claimed.

## 5. Security, operations and limitations

- Parameterised SQL; fixed statements and mode validation. Invalid limits and query lengths are rejected before model work. Model identity and 384-dimensional unit-normalised vector checked at the service boundary.
- Published synthetic/mock content only; current revisions only. No actual student data or Canvas credentials. Read endpoints intentionally have no JWT requirement for this demo catalogue; real institutional content requires access control and data approvals.
- Do not make the native demo public. The original Express server uses its existing listener configuration, and the new service is a development-only stdlib HTTP server, not a hardened production inference service.
- Model endpoint accepts bounded JSON and serial requests, avoids logging query bodies, and returns a generic failure. No distributed rate limiter, request cancellation of inference, or production monitoring yet.
- Catalogue browse is capped at 50, sufficient for the small demonstration; add pagination and filters before larger catalogues.
- SQL functions can return weak semantic neighbours; relevance thresholds and held-out evaluation remain future work. No generated answers or citation quality claims are made.
- Existing legacy endpoints, parser and dependency issues are not remediated by this feature. No paid API or cloud deployment.

## 6. Git lifecycle and rollback

    git add .gitignore backend/src/server.ts backend/src/routes/moduleExplorer.ts backend/src/services/moduleExplorer.ts backend/tests/module_explorer_service.test.cjs backend/scripts/run_module_explorer_backend.sh backend/scripts/test_module_explorer_api.sh backend/scripts/verify_module_explorer_api.py parsing/module_embedding_server.py parsing/tests/test_module_embedding_server.py docs/commits/ST-001-08/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-001-08): expose educational module search API"
    git push
    git log -1 --oneline

Do not stage local patch installer scripts or private environment files. If necessary, stop the two native services with Ctrl+C and revert this commit through git revert after checking dependent frontend commits. No schema rollback or removal of seeded data is necessary because this change introduces no database migration.

## 7. Interview preparation

**Why separate model inference from Express?** It keeps CPU inference in Python, enables model reuse and isolates failure handling. Node remains responsible for HTTP validation, database retrieval and response formatting.

**Why keep the pinned model revision?** Document and query vectors need the same embedding space. A model identifier alone does not prove revision identity; the sidecar returns both, and the API validates them.

**Why use POST for search?** It allows a structured query and avoids placing search text directly in URL histories. It still performs read-only database operations.

**How do you prevent SQL injection?** Use fixed SQL statements with driver-bound parameters and validate modes and limits. A vector is passed as a parameter and cast by PostgreSQL, not concatenated into SQL.

**How would you operate this for a university?** Add an approved identity and role policy, production inference infrastructure, rate limits, service metrics and alerts, privacy assessment, content permissions, accessibility testing and retrieval quality evaluation. The current scope is a local synthetic demonstration.

## 8. Actual Codespace verification — 25 December 2026

- Backend startup and database integration: Passed.
- Catalogue and module details: Passed.
- Keyword, semantic and hybrid API searches: Passed.
- Input validation and SQL injection regression: Passed.
- Existing .gitignore preserved; proposed replacement excluded.
- Paid services used: None.
