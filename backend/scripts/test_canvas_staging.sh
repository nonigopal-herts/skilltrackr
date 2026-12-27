#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest discover -s parsing/tests -p test_canvas_staging.py -v
docker compose up -d --wait db
docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < backend/src/sql/migrations/007_canvas_mock_staging.sql
bash backend/scripts/sync_canvas_mock.sh
bash backend/scripts/sync_canvas_mock.sh
python3 -B -m parsing.sync_canvas_mock --regression-sql | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
# The previous frozen benchmark corpus must still match its labelled manifest.
bash evaluation/scripts/verify_dataset.sh
echo "ST-005-02: real Canvas mock staging and benchmark isolation passed"
