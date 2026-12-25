# ST-002-02 — RAG context assembly, prompt boundary and citation validation

## 1. Purpose

Turn ranked source chunks from ST-002-01 into a bounded evidence context for the future local language model. Define a strict, inspectable draft contract and prevent fabricated citation IDs or invented quotations from being released. The checkpoint does not call a generative LLM or claim to verify factual entailment.

## 2. Design

### 2.1 Context selection and abstention

Validate a question (1–300 characters) and optional module UUID. Validate every candidate's module/document/chunk identity, current-source metadata returned by SQL, revision, source hash, source scope and scores. Reject duplicated chunk IDs and scope mismatches. Keep the SQL ordering; select at most four distinct full passages, each no more than 1,300 characters, with the serialised question/evidence payload limited to 3,600 characters. Skip oversized passages rather than altering source quotations. Labels E1–E4 are assigned server-side after selection.

Initial relevance heuristic: admit a candidate when semantic similarity is at least 0.38, or at least 0.28 with keyword score at least 0.12. Lexical-only candidates are excluded from generation for now. These are conservative starting thresholds chosen for a synthetic demo, not calibrated confidence or a proven rejection boundary. Return insufficient evidence when no candidate survives. Evaluation against labelled in-/out-of-domain and ambiguous examples is required; one smoke example cannot establish generalisation.

### 2.2 Prompt boundary

The fixed system message instructs a future model to answer only with evidence, treat all question/evidence fields as untrusted data, and abstain instead of guessing. The separate user message is a bounded JSON payload containing the question and labelled excerpts (with module code, document title and revision). No raw source URLs or database credentials are sent. Keeping instructions and data separate mitigates an injection path but does not guarantee a model cannot be manipulated.

### 2.3 Model output contract

    {"status":"answered","claims":[{"text":"A supported sentence.","evidence_id":"E1","quote":"Exact words from the excerpt"}]}

Or:

    {"status":"insufficient_evidence","claims":[]}

The validator accepts strict JSON only, up to three short claims, each with one known evidence identifier and a supporting quote of 12–320 characters. Quotations must match a contiguous substring of the corresponding selected excerpt after whitespace normalisation. Reject unknown IDs, invented quotes, missing fields, extra fields, invalid JSON, oversized output and inline citation IDs inside claim text. Resolve full citation metadata only from the server-owned selected context. If validation fails, release no partial draft.

An answered result is explicitly labelled human_review_required and citation_identity_and_quote_only. The validator establishes identity and quotation presence, not whether the generated text follows logically from the quote. Later educator/labelled evaluation must assess groundedness, correctness and appropriateness separately.

## 3. Files

- backend/src/services/ragGrounding.ts: dependency-free context policy, request validation, source validation, prompt assembly, abstention and output/citation validation.
- backend/tests/rag_grounding.test.cjs: eight focused tests for limits, invalid input, source identity, prompt separation, valid citations, fabricated citations, malformed responses and abstention.
- parsing/search_rag_evidence.py: optional --json CLI output with full ordered source identity and excerpt for verification. Default table preview remains compatible.
- parsing/tests/test_rag_evidence_json.py: unit check for full, ordered, read-only evidence JSON transport.
- backend/scripts/verify_rag_context.cjs: exercises context and validation against real DB evidence and an explicitly synthetic draft.
- backend/scripts/test_rag_grounding.sh: repeatable unit and real-source smoke checks.

## 4. Commands and verification

### 4.1 Focused unit tests

    (cd backend && node -r ts-node/register/transpile-only --test tests/rag_grounding.test.cjs)
    python3 -B -m unittest discover -s parsing/tests -p 'test_rag_evidence*.py' -v

Authoring environment: eight Node tests and five Python tests passed (four existing plus one new). Patch and syntax checks passed. No generative inference was used.

### 4.2 Real database context smoke tests

    bash backend/scripts/test_rag_grounding.sh

This queries the existing database via the pinned local MiniLM embedding model. Expected: the in-domain question about finding relevant passages and grounding answers selects ST106 evidence, a synthetic draft with a real quote passes, a made-up citation ID is rejected, and an unrelated astronomy question returns insufficient evidence. The script uses pipefail and read-only SQL; it does not modify documents, create an answer with a generative model, or change DB state. If the unrelated query unexpectedly passes the gate, report the observed scores rather than claiming successful abstention.

### 4.3 Status

Focused unit tests passed in authoring environment. Codespace real-context and out-of-domain smoke test are pending. Full backend typecheck, general retrieval/answer quality evaluation, actual local LLM generation, HTTP endpoint and UI remain outstanding.

## 5. Security and responsible AI boundaries

- Only permitted synthetic/mock source metadata is accepted; SQL is responsible for current/public scope and the context assembler checks identity and optional module scope again.
- Query text and evidence are untrusted and bounded. Prompt assembly prevents application-side role mixing; it is not proof against prompt injection.
- No arbitrary tools, external browsing, source fetching or model-supplied URLs are involved. The generated answer never controls source identity; citation IDs are resolved by the server.
- Strict output validation rejects fabricated or malformed citation references and quotes. A malicious or inaccurate claim could still cite a real but unrelated quote, so semantic entailment and human review remain necessary.
- Thresholds and character budgets are initial heuristics. Future model tokenisation limits and measured latency must be checked before wider use.
- No paid services, public deployment or personal student data.

## 6. Git lifecycle

    git add backend/src/services/ragGrounding.ts backend/tests/rag_grounding.test.cjs backend/scripts/verify_rag_context.cjs backend/scripts/test_rag_grounding.sh parsing/search_rag_evidence.py parsing/tests/test_rag_evidence_json.py docs/commits/ST-002-02/README.md
    git diff --cached --check
    git diff --cached --stat
    git commit -m "feat(ST-002-02): assemble bounded RAG context and validate citations"
    git push
    git log -1 --oneline

Stage only listed files. Revert the commit after checking dependent work if needed; no migration or seeded-data rollback is needed.

## 7. Interview preparation

**Why separate retrieved context from model instructions?** Retrieved content may contain malicious text. Structure it as untrusted data under a fixed role boundary, avoid exposing tools, and validate outputs. Prompting alone is not a security guarantee.

**How do you handle insufficient evidence?** Use a transparent initial relevance gate, cap context, and allow the model to abstain. Evaluate false refusals and unsupported answers on a labelled dataset before tuning the gate.

**What is a hallucinated citation?** An invented reference or quote not present in retrieved material. Map only known context labels to real source metadata and check quotes against the exact source.

**Does a valid citation prove groundedness?** No. A plausible-looking claim can misinterpret a real source. Check claim-level entailment, correctness and learning usefulness with an evaluation set and human reviewers.

**Why bound the context?** To reduce noise, local inference cost and context overflow. The current character limit is a simple initial guard; generation must also respect its actual tokenizer/context window.

## 8. Actual Codespace verification — 25 December 2026

- Node and Python unit tests: Passed.
- Real evidence context assembly: Passed.
- Fabricated citation rejection: Passed.
- Out-of-domain sample abstention: Passed.
- Generative model integration: Pending.
- General groundedness evaluation: Pending.
