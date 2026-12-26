# ST-004-04 — Human review browser acceptance

## Purpose

Complete real browser and database acceptance of the human-led workflow.
Avoid polluting the developer's live review queue or recording fake human
decisions on the actual local dashboard. Tests run on a new disposable
PostgreSQL database inside the existing local container. The actual frozen
synthetic report is imported into that isolated database for realistic
evidence, but all test accounts and decisions are explicitly test-only.

## Coverage

- Real application navigation, sign-in/register, account without reviewer
  permission and explicit test-operator grant.
- Authorised queue, frozen original answer, full citations, reference
  answers, rubric and provenance.
- Native keyboard decision controls, explicit confirmation and client-side
  invalid quotation rejection without a POST.
- Actual API/database approve, edit and reject decisions with rationale,
  reviewer attribution and immutable originals.
- A second browser tab attempts a stale decision and receives a real
  conflict; the existing terminal decision is displayed.
- Reviewer revocation and explicit access recovery.
- Desktop and mobile sign-in, editor, visible content and 393px/320px
  horizontal reflow, no uncaught JavaScript errors or off-origin requests.
- Compare persisted decisions and original claims/citations to the frozen
  report before dropping the test database.

Explicit accessible names matching the visible form labels improve robust
label-based navigation and testing. User-facing approval remains a self-
attested local review, not independent academic validation.

## Run

```bash
bash frontend/scripts/run_review_acceptance.sh
```

Uses existing backend/frontend packages and previously installed Playwright
and Chromium. Runs frontend tests and production build, then creates a
randomly named `skilltrackr_review_test_...` database. The normal backend is
started with that database URL and a new random JWT secret. Only the
temporary database receives the test accounts and decisions. Browser test
checks the database name before any writes. It uses a loopback-only Vite
preview (4173) and the actual backend (4000). It refuses busy ports rather
than stopping unrelated services.

On normal exit or test failure the runner stops only its own processes and
drops only the database it successfully created. Keep Codespace ports
private. If the process is forcibly killed without executing cleanup,
a uniquely named disposable database may remain; check its exact identity
before removing it. No embeddings, LLM or paid service is used. No mock API
responses are provided.

Screenshots remain in
`~/.cache/skilltrackr-browser-tests/artifacts/human-review/`; they contain the
test-only synthetic evaluation workflow. Do not commit build output or
browser artifacts.

## Limitations

This is a local browser acceptance suite, not comprehensive accessibility,
penetration, institutional approval or production validation. In particular,
test-only approvals are not reviews performed by an academic and do not
alter the preliminary evaluation report or the real pending queue. Actual
Codespace acceptance must pass before marking the module complete.
