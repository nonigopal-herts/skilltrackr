# ST-004-03 — Interactive Human Review Dashboard

## Purpose

Allow an authorised reviewer to inspect, evaluate and record a human
decision on each real synthetic evaluation answer. The original AI answer
and source evidence remain unchanged. This is not an academic approval or a
mechanism that publishes answers to students.

## Interface

- Main navigation route `/review`, with a local account sign-in/create flow
  using the existing authentication service. It reuses the existing session
  storage practice; a new account does not automatically receive permission.
- Visible access denied, expired session, unavailable service, loading and
  empty queue states. Retry authorization after a local operator grants access.
- Filter the queue by review status, inspect the question, original claims,
  exact quotations, frozen full excerpts, reference answer, rubric and
  report provenance.
- Choose approve, edit or reject, provide a rationale and explicitly confirm
  personal inspection before recording a final decision. For edits, reviewers
  can change one to three claims and select only original citations; the
  quotation must occur exactly in the selected source. Server validation is
  authoritative, not the UI check.
- After recording, show the final decision, reason, attributed reviewer and
  reviewed answer (or no reviewed answer after rejection). A stale second
  decision refreshes the existing record rather than overwriting it.
- Labelled controls, native radio buttons/checkboxes/disclosures, visible
  focus, responsive layout and text-labelled status. Browser acceptance and
  accessibility checks on rendered content are a separate step.

## Verification

```bash
bash frontend/scripts/run_review_demo.sh --verify
```

Runs frontend decision-logic tests, production build and real same-origin
Vite proxy checks against the normal backend. Unauthenticated reviewer calls
are refused; the existing authentication endpoint is tested with a nonexistent
fixture account. No role or human decision is created by this verification.
Actual saved synthetic queue import is idempotent.

## Demonstration

```bash
bash frontend/scripts/run_review_demo.sh
```

Open the private Codespace forwarded port 5173 at `/review`. No embedding or
generation service is started. Sign in with a local demo account, or create
one from the review page. In a second terminal, grant reviewer rights to the
exact email you registered:

```bash
bash backend/scripts/set_review_permission.sh grant YOUR_REGISTERED_EMAIL
```

Click **Retry access** in the review page. Inspect evidence before explicitly
recording a decision. You can revoke the assignment with the same command
using `revoke`.

Use a private port, demo credentials and synthetic data only. The local
launcher generates a random JWT secret if not supplied; after restart a
previous login session may need refreshing. No credentials belong in Git.

## Limitations

The dashboard intentionally handles the frozen synthetic evaluation queue,
not unapproved student data or fresh LLM requests. Decisions are terminal
for each imported item. The current identity/session approach is a local
demonstration, not institutional SSO, compliance, or production-grade security.
The earlier AI-assisted preliminary evaluation report remains unchanged;
individual human review decisions do not convert those metrics into academic
validation. No automatic learner publication is performed.

## Actual Codespace verification

- Frontend tests: 5/5 passed.
- Production build: Passed.
- Real review queue import: Passed.
- Same-origin reviewer API proxy: Passed.
- Unauthenticated access refusal: Passed.
- Authentication proxy: Passed.
