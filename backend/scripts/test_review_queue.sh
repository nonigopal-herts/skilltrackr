#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install existing backend dependencies first." >&2; exit 1; }
python3 -B -m unittest discover -s evaluation/tests -p 'test_review_import*.py' -v
(cd backend && node -r ts-node/register/transpile-only --test tests/review_queue.test.cjs)
docker compose up -d --wait db
bash evaluation/scripts/import_review_queue.sh
bash evaluation/scripts/import_review_queue.sh
DATABASE_URL="$(docker compose exec -T db sh -c 'printf "%s\000%s\000%s" "$POSTGRES_USER" "$POSTGRES_PASSWORD" "$POSTGRES_DB"' | python3 -c 'import sys,urllib.parse as u; f=sys.stdin.buffer.read().decode().split("\0"); assert len(f)==3 and all(f); a,b,c=(u.quote(x,safe="") for x in f); print("postgres://"+a+":"+b+"@127.0.0.1:5432/"+c)')"
export DATABASE_URL
(cd backend && node -r ts-node/register/transpile-only tests/review_queue.integration.cjs)
echo "ST-004-02: real review import and authenticated API checks passed"
