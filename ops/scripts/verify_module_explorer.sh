#!/usr/bin/env bash
# Full regression for the synthetic ST-001 fixture; no seeding or deployment.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
mode="${1:---acceptance}"
if [[ "$mode" != "--acceptance" && "$mode" != "--verify" ]]; then
  echo "Usage: $0 [--acceptance|--verify]" >&2; exit 1
fi
if [[ "$mode" == "--acceptance" && ! -d "$HOME/.cache/skilltrackr-browser-tests/node_modules/playwright" ]]; then
  echo "Run bash frontend/scripts/install_module_browser_tests.sh first, or use --verify for HTTP tests only." >&2
  exit 1
fi
echo "=== Python unit tests ==="
python3 -B -m unittest discover -s parsing/tests -v
echo "=== Express service unit tests ==="
(cd backend && node -r ts-node/register/transpile-only --test tests/module_explorer_service.test.cjs)
echo "=== Frontend unit tests and production build ==="
(cd frontend && node --test tests/moduleExplorer.test.js && npm run build)
echo "=== PostgreSQL regression suite ==="
docker compose up -d --wait db
for name in schema seed chunks embeddings keyword_search semantic_search hybrid_search; do
  file="backend/tests/sql/module_explorer_${name}.sql"
  echo "--- $name ---"
  docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$file"
done
echo "=== Real local application integration ==="
bash frontend/scripts/run_module_explorer_demo.sh "$mode"
if [[ "$mode" == "--acceptance" ]]; then
  echo "ST-001-10: full automated Module Explorer acceptance passed"
else
  echo "ST-001-10: unit, build, SQL and HTTP checks passed; browser checks skipped"
fi
