#!/usr/bin/env bash
# Validate labels against actual current PostgreSQL data without modifying the corpus.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest discover -s evaluation/tests -p 'test_dataset.py' -v
docker compose up -d --wait db
docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < evaluation/scripts/export_catalogue.sql | python3 -B -m evaluation.validate_dataset --catalogue-stdin
echo "ST-003-01: real evaluation dataset and catalogue checks passed"
