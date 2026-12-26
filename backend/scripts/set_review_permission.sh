#!/usr/bin/env bash
# Run locally by the database operator. No public reviewer assignment API.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ "$#" -ne 2 || ( "$1" != "grant" && "$1" != "revoke" ) || -z "$2" ]]; then
  echo "Usage: $0 grant|revoke EXACT_REGISTERED_EMAIL" >&2
  exit 1
fi
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v action="$1" -v reviewer_email="$2"' sh "$1" "$2" <<'SQL'
CREATE TEMP TABLE reviewer_target ON COMMIT DROP AS
SELECT id FROM users WHERE email=:'reviewer_email';
DO $check$
BEGIN
  IF (SELECT count(*) FROM reviewer_target) <> 1 THEN
    RAISE EXCEPTION 'Registered account not found';
  END IF;
END;
$check$;
INSERT INTO rag_reviewers(user_id,is_active)
SELECT id, :'action' = 'grant' FROM reviewer_target
ON CONFLICT (user_id) DO UPDATE SET is_active=EXCLUDED.is_active;
SELECT r.is_active AS reviewer_active FROM rag_reviewers r JOIN reviewer_target t ON r.user_id=t.id;
SQL
