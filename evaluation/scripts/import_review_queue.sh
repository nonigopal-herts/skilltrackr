#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
version="${1:-all}"
[[ "$#" -le 1 ]] || { echo "Usage: $0 [all|1.0.0|2.0.0]" >&2; exit 1; }
python3 -B -m evaluation.import_review_queue --dataset-version "$version" | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
echo "Actual synthetic RAG review queue import verified ($version)"
