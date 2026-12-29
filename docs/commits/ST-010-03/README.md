# ST-010-03 — Retire the old career course catalogue

## Scope

- Remove the two obsolete seed CSV files (`courses.csv`, `courses_old.csv`) and their unused seed/embedding code. The source-checked 150-resource manifest is the default and only career-course seed.
- Explicitly remove the 255 inactive legacy course records from the previously verified Codespace, and only their dependent embeddings and save/hide/completion actions. A fresh or already-clean database with zero legacy records is accepted as a no-op. Any other legacy count, active legacy row, missing verified record/vector, or unexpected catalogue origin stops cleanup.
- Do not modify the five educational tools, user accounts, profile, CV metadata/files, user skills, or current-course actions. Historical Git commits still contain the original CSV files; the current branch no longer does.
- Database cleanup is **not** a startup migration. Running the patch/normal launcher will not delete user history.

## Run in the existing Codespace

Stop the local application (Ctrl+C). Keep the existing PostgreSQL container and volume. From the repository root:

```bash
docker compose up -d --wait db
python3 -B -m unittest discover -s backend/tests -p test_course_catalogue_cleanup.py -v
python3 -B backend/scripts/cleanup_course_catalogue.py --check
```

Check the counts and the number of old-course user actions. When no old-course actions exist:

```bash
python3 -B backend/scripts/cleanup_course_catalogue.py --apply
python3 -B backend/scripts/cleanup_course_catalogue.py --verify
```

If old-course actions exist, the default apply refuses. Only after consciously agreeing to remove those actions (not other user data) use `--apply --allow-legacy-actions`.

## Backup and preservation

Before deletion, a full custom-format logical dump of this application database (excluding owner/ACL metadata) is written to a private unique directory under the checkout's parent, e.g. `/workspaces/.skilltrackr-backups/ST-010-03-*/database.dump`. It contains sensitive application data including account hashes and extracted CV text; do not upload it, commit it, or share it. The script checks archive inventory, reads/decodes the archive using pg_restore without restoring into any database, and writes its SHA-256 and count/digest snapshot. This verifies archive readability, not a trial database restore. File assets outside the database are not part of the dump and are not touched by cleanup.

A transaction obtains the same importer advisory lock and locks the three affected tables. If the pre-delete state differs from the backup preflight, the operation is refused. It deletes only inactive legacy course rows. Existing course foreign keys cascade their vectors and actions. The transaction compares the full-row count/digest of every other public table and the retained course/vector/action sets; any difference causes rollback, before commit. The committed state is independently reread.

No backup data is logged except the private archive path, SHA-256 and aggregate counts. Recovery, if ever needed, should first be tested against a separate database; do not blindly overwrite the live database with the dump. Retain the backup until the regression suite is complete and the user confirms it is no longer needed.

## Regression

```bash
set -o pipefail
bash frontend/scripts/run_module_explorer_demo.sh --portfolio-acceptance 2>&1 | tee /tmp/ST-010-03.log
python3 -B backend/scripts/cleanup_course_catalogue.py --verify
```

Expect 150 source-checked active resources and embeddings, zero inactive legacy courses/vectors/actions, idempotent seeding, and the original plus five-module acceptance checks. No new service or dependency. The actual backup, SQL transaction and live acceptance checks must be verified in the Codespace; offline unit tests cover orchestration and refusal paths.
