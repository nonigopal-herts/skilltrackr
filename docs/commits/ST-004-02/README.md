# ST-004-02 — Actual review queue import and reviewer API

## Purpose

Turn the verified RAG benchmark into a usable human-review queue. Import the
five actual answered synthetic evaluation cases with seven generated claims.
Unsupported cases already abstained and are not reviewable answers. No
decision is inferred from the preliminary AI-assisted review.

## Import and access control

The Python importer validates the frozen report, dataset, bound review,
case inventory, synthetic source scope and exact quotations. It emits a
base64-encoded JSON payload decoded inside PostgreSQL; generated text is not
interpolated directly into SQL. Re-import preserves existing originals and
decisions and refuses conflicting content. No question is sent to a model.

Reviewer authorization uses the existing signed login session, a configured
JWT secret of at least 32 bytes, HS256 validation including expiry, and an
active database reviewer assignment checked on every request. The legacy
development fallback is not permitted for this route. Reviewer attribution is
derived from the verified session, never from a client-supplied actor field.
The database enforces one final decision and immutable original evidence.

A registered local demo account is assigned by the database operator:

```bash
bash backend/scripts/set_review_permission.sh grant YOUR_REGISTERED_EMAIL
# Disable further reviewer requests without rewriting history:
bash backend/scripts/set_review_permission.sh revoke YOUR_REGISTERED_EMAIL
```

This is a local operator procedure, not a public role-management API.
Use a private Codespace with synthetic data and an explicitly configured
strong random JWT secret. The existing native backend launcher creates a
random secret for the session if none is set; sign in again after a restart.
Do not commit credentials or tokens. Production authentication and security
review remain outside this demo.

## API

All routes require an active reviewer and return Cache-Control: no-store.

| Method and route | Purpose |
| --- | --- |
| GET /api/review/me | Check active reviewer assignment |
| GET /api/review/items?status=pending | Filter the bounded queue (all/pending/approved/edited/rejected) |
| GET /api/review/items/:id | Inspect frozen answer, evidence, rubric and decision |
| POST /api/review/items/:id/decision | Record one approved/edited/rejected decision |

Decision body: `{"decision":"approved","rationale":"..." }`.
For an edited decision, supply `editedClaims` containing one to three objects
with `text`, `citation_id` and an exact `quote` from original cited evidence.
Rejected/approved decisions cannot supply edited claims. Unknown body fields
are refused. Errors differentiate missing authentication, unauthorized users,
invalid request, missing item, already-finalized decision and evidence
constraint failure. All SQL input is bound.

The exact-source quotation constraint remains structural. Humans must assess
semantic correctness, completeness and educational value. The approved
reviewed claims remain a local review record, not automatic publication to
learners or a change to the original saved benchmark.

## Verification

From the repo root run:

```bash
bash backend/scripts/test_review_queue.sh
```

Runs focused Python and backend service tests, starts the existing database
if needed, imports the real report twice to confirm idempotency, and exercises
the real Express router using HTTP and PostgreSQL. The HTTP acceptance fixture
uses temporary test users and cases within a rollback-only transaction.
Actual imported benchmark items remain in the queue; no test decisions
persist. No embeddings, LLM, cloud deployment or paid service is needed.

The review dashboard, user interaction and browser acceptance will follow.
This step does not implement institutional identity integration, independent
academic approval or a production-ready release workflow.

## Actual Codespace verification

- Actual RAG review items imported: 5.
- Repeated import: Zero duplicate records.
- Authentication and reviewer authorization: Passed.
- Approve/edit/reject workflow: Passed.
- Evidence validation and duplicate prevention: Passed.
- Original answer preservation: Passed.
- Test fixture rollback: Successful.
