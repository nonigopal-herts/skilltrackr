#!/usr/bin/env bash
# Real browser acceptance, isolated DB; never write test decisions to the user's live database.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
tool_home="$HOME/.cache/skilltrackr-browser-tests"
[[ -d "$tool_home/node_modules/playwright" && -d "$tool_home/browsers" ]] || {
  echo "Browser tooling missing. Run: bash frontend/scripts/install_module_browser_tests.sh" >&2; exit 1;
}
[[ -x frontend/node_modules/.bin/vite && -x backend/node_modules/.bin/ts-node ]] || {
  echo "Install existing frontend/backend dependencies first." >&2; exit 1;
}
python3 - <<'PY'
import socket
for port in (4000,4173):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1",port)) == 0:
            raise SystemExit(f"Port {port} is busy; stop that service yourself.")
PY
python3 -B -m unittest discover -s evaluation/tests -p 'test_review_import*.py' -v
(cd backend && node -r ts-node/register/transpile-only --test tests/review_queue.test.cjs)
(cd frontend && node --test tests/reviewQueue.test.js && npm run build)
docker compose up -d --wait db
test_db="skilltrackr_review_test_$(python3 -c 'import secrets; print(secrets.token_hex(8))')"
[[ "$test_db" =~ ^skilltrackr_review_test_[a-f0-9]{16}$ ]] || exit 1
logs="$(mktemp -d)"
backend_pid=""
preview_pid=""
db_created=0
cleanup() {
  status=$?
  for pid in "$preview_pid" "$backend_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$db_created" -eq 1 ]]; then
    if docker compose exec -T db sh -c 'dropdb --force -U "$POSTGRES_USER" "$1"' sh "$test_db"; then
      echo "Temporary review test database removed: PASS"
    else
      echo "Temporary database cleanup failed for $test_db; no live database was targeted." >&2
      status=1
    fi
  fi
  if [[ "$status" -ne 0 ]]; then
    echo "Review acceptance failed. Local logs: $logs" >&2
    tail -n 15 "$logs/backend.log" "$logs/preview.log" 2>/dev/null || true
  else
    rm -rf "$logs"
    echo "ST-004-04: real human review browser acceptance checks passed"
    echo "ST-007-05: dual-dataset human review browser acceptance passed"
  fi
  trap - EXIT
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker compose exec -T db sh -c 'createdb -U "$POSTGRES_USER" "$1"' sh "$test_db"
db_created=1
export REVIEW_ACCEPTANCE_DB="$test_db"
DATABASE_URL="$(docker compose exec -T db sh -c 'printf "%s\000%s" "$POSTGRES_USER" "$POSTGRES_PASSWORD"' | python3 -c 'import sys,urllib.parse as u; f=sys.stdin.buffer.read().decode().split("\0"); assert len(f)==2 and all(f); a,b=(u.quote(x,safe="") for x in f); print("postgres://"+a+":"+b+"@127.0.0.1:5432/"+sys.argv[1])' "$test_db")"
export DATABASE_URL
export JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(48))')"
export UPLOAD_DIR="$logs/uploads" PROFILE_PIC_DIR="$logs/profile_pics"
export CORS_ORIGINS="http://127.0.0.1:4173"
mkdir -p "$UPLOAD_DIR" "$PROFILE_PIC_DIR"
(
  cd backend
  exec ./node_modules/.bin/ts-node --transpile-only src/server.ts
) > "$logs/backend.log" 2>&1 &
backend_pid=$!
ready() {
  local url="$1" pid="$2"
  for i in $(seq 1 90); do
    kill -0 "$pid" 2>/dev/null || return 1
    if curl --silent --fail --max-time 2 "$url" >/dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
ready "http://127.0.0.1:4000/api/modules?limit=1" "$backend_pid"
for attempt in 1 2; do
  python3 -B -m evaluation.import_review_queue --dataset-version all | docker compose exec -T db sh -c 'psql -X -v ON_ERROR_STOP=1 -1 -U "$POSTGRES_USER" -d "$1"' sh "$test_db"
done
(
  cd frontend
  export MODULE_API_PROXY_TARGET=http://127.0.0.1:4000
  exec ./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
) > "$logs/preview.log" 2>&1 &
preview_pid=$!
ready "http://127.0.0.1:4173/review" "$preview_pid"
node frontend/tests/humanReview.browser.cjs
