# SkillTrackr — RAG Learning Assistant

A private, local educational AI portfolio prototype using the synthetic module
catalogue created in ST-001. The application supports evidence-grounded
learning questions; it is not a deployed or institution-approved AI service.

## Start the demo

Prerequisites: the existing PostgreSQL/pgvector database, seeded modules and
chunks, their local MiniLM embeddings, Node dependencies and the verified
llama.cpp/Qwen 2.5 model assets from ST-002-03.

From the repository root:
```bash
bash frontend/scripts/run_module_explorer_demo.sh --rag
```

Open the printed /assistant URL on PRIVATE port 5173. Keep model ports 8002
and 8010 and backend port 4000 private. Do not enter personal data, confidential
material or assessed coursework. Ctrl+C stops the demo-owned services.

## Suggested walkthrough

1. Open Learning Assistant. Ask the first sample question about finding
   relevant passages and grounding answers in cited evidence.
2. Inspect the generated claim, its exact quote and the cited document
   revision. Expand source identity and request diagnostics.
3. Explain why checked quotations and source identity do not prove the claim
   is factually correct: human review remains necessary.
4. Ask the Neptune sample question. Explain the explicit insufficient-evidence
   state and why no unsupported answer is released.
5. Open Module Explorer, choose Semantic Search and Grounded AI (ST106), and
   select Ask about this module. Confirm the assistant's module scope.
6. Explain technical failures separately from educational abstention:
   unavailable model or embedding service yields an explicit error; keyword
   search remains independently usable.

## Architecture

React -> same-origin Vite development proxy -> Express RAG API
-> MiniLM query embedding -> PostgreSQL/pgvector hybrid chunk retrieval
-> bounded context and relevance rule -> local quantised Qwen 2.5 via llama.cpp
-> structured output and citation validation -> checked claims or abstention.

No paid model API or cloud deployment is required. Local inference still
consumes CPU, memory and time. The service guard permits one request at a time.
A client timeout does not cancel inference on the backend.

## Verify

- `bash frontend/scripts/run_module_explorer_demo.sh --rag-verify`:
  unit tests, build, and actual HTTP integration through Vite.
- `bash frontend/scripts/run_module_explorer_demo.sh --rag-acceptance`:
  real Chromium checks covering desktop/mobile, citations, module scoping,
  invalid inputs, abstention, model-service and embedding-service outages.
  Requires the already-installed Playwright Chromium tooling; if missing,
  use `bash frontend/scripts/install_module_browser_tests.sh`.

Browser screenshots are written under
~/.cache/skilltrackr-browser-tests/artifacts/rag-assistant/ (outside Git).

## Boundaries

Source identity and quotation presence are validated; semantic entailment,
answer correctness and educational suitability are not guaranteed.
Relevance thresholds are heuristic and uncalibrated. The model can abstain
even when useful evidence exists. This demo has no formal accessibility,
privacy or security certification, no production authentication for its RAG
endpoint, and no actual Canvas connection or academic review workflow yet.
Evaluation, responsible AI and simulated LMS integration are subsequent
modules. The demo catalogue is synthetic only.
