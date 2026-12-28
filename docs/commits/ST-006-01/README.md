# ST-006-01 — Integrated educational portfolio

## Purpose

Present the original MSc course recommendation project and all five new
educational tools through one honest entry point. Remove fictitious
testimonials, placeholder partner logos and unverified claims about
production security, scale, paid upgrades and learner outcomes.

The original course directory, authentication, profile, CV upload,
recommendation and path-planning routes are preserved.

## Run from the existing Codespace

```bash
bash frontend/scripts/run_module_explorer_demo.sh --portfolio
```

This reuses the installed local embedding/LLM models, existing database,
native backend and Vite. Open port 5173 privately at the root URL.
Keep model and backend ports private. Requires the synthetic catalogue,
embeddings, frozen evaluation reports and previously synchronised Canvas
mock staging records. Review access remains restricted to explicitly
assigned local demo accounts. The launcher does not grant permissions,
publish staged content, or automatically approve answers.

For real production-build browser integration:

```bash
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance
```

The runner builds React and serves the build with the same-origin API
proxy, launches the actual local services and checks all five tools:

- Real hybrid search and module-to-assistant scoped navigation.
- Actual local generation, checking cited source scope and quotations,
  or an honest explicit model abstention if the model cannot answer.
- Both recorded evaluation views (24 retrieval and 8 RAG cases).
- Reviewer sign-in and real unauthenticated API refusal; no test review
  decisions or accounts are created.
- Actual Canvas mock summary, four staged modules, and isolation from
  the fifteen-module published synthetic catalogue.
- Keyboard entry, mobile 393px and 320px home reflow and all five links.

The focused acceptance suites for each module remain available. This is
an integration smoke test, not a replacement for them. No real institutional
LMS integration, cloud deployment, GDPR compliance, WCAG conformance,
security accreditation or educational effectiveness is claimed.
Actual independent human academic review remains pending.

Actual Codespace acceptance results: pending.

## Actual Codespace verification

- Sequential AI model startup: Passed.
- Production frontend build: Passed.
- Hybrid search and scoped RAG generation: Passed.
- Evaluation dashboard: Passed.
- Reviewer access control: Passed.
- Canvas staging isolation: Passed.
- Desktop and mobile browser acceptance: Passed.
- Five integrated routes: Passed.
