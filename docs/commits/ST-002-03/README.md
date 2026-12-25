# ST-002-03 — Local CPU generative LLM integration

## 1. Purpose

Complete the first real retrieval → prompt → generation → citation validation pipeline for the synthetic educational assistant. Keep inference local inside the development Codespace, with no hosted AI API, API key, GPU assumption or deployment.

## 2. Runtime and model selection

The Codespace previously reported two CPU cores and 7.8 GiB total RAM. Use a quantised small instruction model and a compact CPU runtime rather than downloading a GPU image or full precision model.

- Runtime: llama.cpp build b13712, Linux x86_64 CPU release archive, approximately 25 MB compressed. This is a pinned upstream build/prerelease, not a production support claim.
- Generation model: official Qwen/Qwen2.5-1.5B-Instruct-GGUF, Q4_K_M, approximately 1.12 GB. Pinned revision dd26da440ef0330c47919d1ecae0966d24022222.
- Runtime archive SHA-256: d3c9ba3865eb52b2eea80f84a3185cf6a2cb4b5a80c8909d43f5eda2368bfeec.
- Model SHA-256: 6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e.
- Embedding model stays MiniLM from ST-001-04. Do not confuse embedding and answer-generation models.

Source references: [runtime release](https://github.com/ggml-org/llama.cpp/releases/tag/b13712), [pinned model file and checksum](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/dd26da440ef0330c47919d1ecae0966d24022222/qwen2.5-1.5b-instruct-q4_k_m.gguf), [pinned llama.cpp server documentation](https://github.com/ggml-org/llama.cpp/blob/b13712/tools/server/README.md).

The runtime and model are installed under the user's home cache, not in Git or a privileged system directory. Actual RAM, latency and answer quality need measurement in Codespace.

## 3. Architecture and design

### 3.1 CPU inference

Run llama-server only on 127.0.0.1:8010, with a fixed alias, two CPU threads, GPU layers zero, one server slot, 4,096-token context window and UI disabled. Context shift is disabled to avoid silently shifting an oversized conversation; the existing bounded context policy is retained. The client requests no tools, no streaming and no external actions with a 400-token generation cap and 180-second client deadline.

### 3.2 Structured generation and citation constraint

The server provides an OpenAI-compatible chat endpoint locally. This is not a call to a hosted OpenAI service. Send the fixed system and data-only user messages from ST-002-02 and request schema-constrained JSON. For each selected excerpt, derive up to three exact normalised quote options (sentences, or bounded contiguous prefixes); pair a context label with that passage's quote enum in a schema alternative. This constrains the decoder's citation/quote choices while leaving the model to generate the claim text. Return only complete stop-terminated responses from the expected model alias. Reject malformed/truncated output, unexpected tools and model mismatch.

The independent ST-002-02 validator still verifies every citation ID and quote after inference. No draft that fails validation is released. When the relevance policy abstains, the model is not invoked. A correctly formed citation does not prove claim entailment, and all generated answers require human review. Initial model and parameters are choices made for this local environment, not optimised or guaranteed.

### 3.3 Observability

Capture measured request latency and prompt/completion/total token usage when the local server provides valid counters. Missing counters remain null, not fabricated. Timeout, unavailable inference and invalid model responses have different error codes. The smoke test prints actual source metadata and cited draft only after successful validation (on failure, a bounded unreleased synthetic draft may be printed for diagnosis).

## 4. Files and verification

- ops/scripts/install_local_llm.sh — unprivileged, explicit installation with disk check, pinned downloads and SHA-256 verification.
- ops/scripts/run_local_llm.sh — pinned model, local-only CPU listener; checks model checksum on startup.
- backend/src/services/localRagModel.ts — fixed local HTTP endpoint, response schema, bounded generation, telemetry and error handling.
- backend/tests/local_rag_model.test.cjs — six mock HTTP/schema/response tests.
- backend/scripts/verify_local_rag_model.cjs — real evidence, local generation and independent structural validation.
- backend/scripts/test_local_rag_model.sh — unit checks and temporary CPU server integration with actual source queries.

### 4.1 Install local runtime and model once

    bash ops/scripts/install_local_llm.sh

Approximately 1.12 GB model plus a 25 MB compressed CPU archive, with additional extracted-file space. At least 2 GiB free is recommended. No sudo or new Docker image; requires GitHub/Hugging Face connectivity and Linux x86_64. The script refuses a checksum mismatch and never silently replaces an existing incorrect cached file. Expected Local LLM: READY. This is an explicit opt-in download, not part of applying the code patch.

### 4.2 Unit and real generative verification

    bash backend/scripts/test_local_rag_model.sh

Expected: six model-adapter unit tests; local server readiness; a real source-grounded sample with valid ST106 citation(s); latency and usage counters if supplied; out-of-domain sample abstention before inference; final ST-002-03 pass. The script starts and stops only its own LLM process, and does not change the database or model files. Inference may be slow on two CPU cores. It needs the existing embedding venv, seeded pgvector data and backend dependencies. If port 8010 is occupied, stop an earlier LLM yourself. On model failure, report the actual diagnostic rather than treating a failed draft as success.

To start the model separately later:

    bash ops/scripts/run_local_llm.sh

Keep port 8010 unforwarded. Ctrl+C stops the process.

### 4.3 Verification status

Authoring environment: six adapter tests passed with mocked HTTP, and patch/shell syntax checks passed. Actual runtime installation, CPU generation, evidence quality, performance measurement and end-to-end HTTP/UI integration are pending until the Codespace test is run.

## 5. Security and educational limitations

- The model endpoint is fixed to loopback, redirects are refused and no API key or hosted service is used. Do not expose the LLM port to the internet.
- Runtime and model downloads are pinned and checked against published SHA-256 hashes. A matching hash is integrity evidence, not a complete supply-chain audit. The runtime build and model are externally distributed software with their own licenses.
- Source text/questions remain untrusted. Constrained JSON and exact quote choices reduce invalid output, but cannot guarantee safety, correctness or entailment. Human review and labelled evaluation are essential.
- Small quantised model has limited capability. The in-domain smoke test supports only one sample; no general answer-quality claim or measured latency is made until verified.
- The one-slot server and request deadline limit local concurrency and waiting; API rate limiting, inference cancellation semantics and production monitoring are later work.
- The synthetic catalogue is not real Canvas content or student data. No institutional production approval, public deployment or paid inference.

## 6. Git lifecycle

    git add ops/scripts/install_local_llm.sh ops/scripts/run_local_llm.sh backend/src/services/localRagModel.ts backend/tests/local_rag_model.test.cjs backend/scripts/verify_local_rag_model.cjs backend/scripts/test_local_rag_model.sh docs/commits/ST-002-03/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-002-03): integrate local quantised LLM generation"
    git push
    git log -1 --oneline

Stage only the implementation files, not model weights, downloaded binaries, logs or installer scripts. Use git revert if necessary after checking dependent work. No database migration or source-data removal is required. Stop the local model before cleaning its dedicated home cache; do not remove unrelated models or runtime libraries.

## 7. Interview preparation

**Why choose a local quantised model?** The 2-CPU environment limits resources. Quantisation reduces model weight memory and avoids paid external inference; its accuracy/latency trade-offs need evaluation.

**How do you constrain model output?** Supply a JSON schema with permitted evidence labels and exact source quote choices, then independently validate the model response before releasing it. Do not stream unvalidated partial answers.

**What does the result prove?** Actual generative inference can be integrated with retrieval and traceable citations. Valid citation identity does not establish factual entailment or educational value.

**How do you control running costs?** Local CPU, fixed context and output limits, single inference slot and measured latency/token counts. No per-token service fee, though Codespace compute/storage are still resources.

**How would you prepare for Imperial deployment?** Work with ICT/security/education teams to choose approved model services, verify access boundaries and data processing, evaluate outputs, record human review, test accessibility, and monitor incidents and running costs.

## 8. Actual Codespace verification — 25 December 2026

- Local Qwen2.5 1.5B CPU inference: Passed.
- Unit tests: 6/6 passed.
- Generation latency: 20,603 ms.
- Prompt tokens: 553.
- Completion tokens: 54.
- Total tokens: 607.
- ST106 citation and quotation validation: Passed.
- Out-of-domain abstention before generation: Passed.
- Paid inference services: None.
- Answer completeness and general groundedness evaluation: Pending.
