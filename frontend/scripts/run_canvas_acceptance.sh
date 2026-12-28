#!/usr/bin/env bash
# Production preview and real read-only Canvas staging browser acceptance.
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
    with socket.socket() as sock:
        sock.settimeout(1)
        if sock.connect_ex(("127.0.0.1",port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop that existing service yourself.")
PY
(cd backend && node -r ts-node/register/transpile-only --test tests/canvas_stage.test.cjs)
(cd frontend && node --test tests/canvasStage.test.js && npm run build)
docker compose up -d --wait db
logs="$(mktemp -d)"
backend_pid=""
preview_pid=""
cleanup() {
  result=$?
  for pid in "$preview_pid" "$backend_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$result" -ne 0 ]]; then
    echo "Canvas acceptance failed. Local logs: $logs" >&2
    tail -n 15 "$logs/backend.log" "$logs/preview.log" 2>/dev/null || true
  else
    rm -rf "$logs"
    echo "ST-005-04: real Canvas dashboard browser acceptance checks passed"
  fi
  trap - EXIT
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
export CORS_ORIGINS="http://127.0.0.1:4173"
bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
(
  cd frontend
  export MODULE_API_PROXY_TARGET=http://127.0.0.1:4000
  exec ./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
) > "$logs/preview.log" 2>&1 &
preview_pid=$!
for url in http://127.0.0.1:4000/api/canvas/overview http://127.0.0.1:4173/canvas; do
  ready=0
  for i in $(seq 1 90); do
    kill -0 "$backend_pid" 2>/dev/null && kill -0 "$preview_pid" 2>/dev/null || break
    if curl --silent --fail --max-time 2 "$url" >/dev/null; then ready=1; break; fi
    sleep 1
  done
  [[ "$ready" -eq 1 ]] || { echo "Service readiness failed: $url" >&2; exit 1; }
done
node frontend/tests/canvasDashboard.browser.cjs
