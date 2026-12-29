#!/usr/bin/env bash
# Verify v2 labels and both actual catalogue fingerprints without any inference.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest evaluation.tests.test_technical_dataset evaluation.tests.test_dataset -v
docker compose up -d --wait db
snapshot="$(mktemp)"
trap 'rm -f "$snapshot"' EXIT
docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < evaluation/scripts/export_catalogue.sql > "$snapshot"
python3 -B -m evaluation.validate_dataset --dataset evaluation/datasets/skilltrackr-v1.json --catalogue-stdin < "$snapshot"
python3 -B -m evaluation.validate_dataset --dataset evaluation/datasets/skilltrackr-technical-v2.json --catalogue-stdin < "$snapshot"
(cd frontend && npm run build)
echo "ST-007-01: versioned technical questions, exact source labels and unchanged v1 corpus passed"
