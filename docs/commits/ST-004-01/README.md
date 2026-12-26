# ST-004-01 — Responsible AI and human review database foundation

## Purpose

Build a human-led review workflow for the actual saved synthetic RAG
evaluation. A structurally valid citation is not necessarily semantic evidence.
A reviewer must be able to inspect the original response and choose approve,
edit or reject, with a reason. This change provides the database foundation,
not a claim that the application has already been human-reviewed.

## Design

- `rag_reviewers` records explicit reviewer assignments to existing user
  accounts. No registration self-assignment. A disabled assignment cannot
  submit a new decision, but attribution remains available.
- `rag_review_items` stores a frozen original generated answer, evidence,
  rubric, reference answer, run/case ID, report and dataset fingerprints.
  The intended import is only the saved synthetic evaluation, not student
  queries, resumes or arbitrary browser-submitted content.
- `rag_review_decisions` records one final approve/edit/reject decision,
  reviewer identity, rationale and timestamp. Edits are separate claims,
  restricted to references and literal quotations from the frozen evidence.
- `rag_review_queue` derives pending/approved/edited/rejected state without
  storing duplicate status. A pending or rejected case has no reviewed claims;
  approved uses the original, edited uses the corrected claims.
- Append-only items and decisions are enforced by triggers for ordinary
  UPDATE/DELETE operations; a primary key prevents double final decisions.
  Active reviewer assignments are checked under a row lock.

The original evidence snapshot is deliberately independent of mutable module
documents. Literal quote and citation checks ensure structural integrity only;
they cannot prove semantic support or educational correctness. The human
reviewer must evaluate those separately.

## Verification

```bash
docker compose up -d --wait db

docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/006_rag_human_review.sql

docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/tests/sql/rag_human_review.sql
```

Re-running the additive migration is supported. The regression test creates
temporary synthetic users, a reviewer assignment and three review cases
within a transaction, then rolls all fixtures back. It covers pending state,
all three decisions, disabled/unassigned reviewer rejection, quote integrity,
required reason, duplicate decision refusal and immutability.

The migration is also registered in the existing transactional educational
schema initializer. It requires the existing users table, which is initialized
before educational migrations in the backend.

## Scope and limitations

No existing answers are modified; no AI output is automatically approved.
The application endpoints, explicit reviewer provisioning, actual report
import, and review interface will follow. This database schema does not yet
provide HTTP access control, independently verify reviewer identity or enforce
semantic accuracy. Privileged database owners can alter the schema/records;
this is not a tamper-proof or regulatory audit system. Only synthetic data is
intended, not live educational records. A production system would require
approved identity/access controls, retention processes, and institutional
privacy/security review.

## Actual Codespace verification

- Database migration: Passed.
- Pending/approve/edit/reject workflow: Passed.
- Reviewer assignment enforcement: Passed.
- Evidence validation: Passed.
- Immutable decision checks: Passed.
- Test transaction rollback: Successful.
