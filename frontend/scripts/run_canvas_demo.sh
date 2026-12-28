#!/usr/bin/env bash
# Local read-only staging dashboard; no model or LMS instance needed.
set -euo pipefail
mode="${1:-}"
[[ -z "$mode" || "$mode" == "--verify" ]] || { echo "Usage: $0 [--verify]" >&2; exit 1; }
cd "$(git rev-parse --show-toplevel)"
[[ -x frontend/node_modules/.bin/vite && -x backend/node_modules/.bin/ts-node ]] || { echo "Install existing frontend/backend dependencies first." >&2; exit 1; }
python3 - <<'PY'
import socket
for port in (4000,5173):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1",port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the existing service yourself.")
PY
if [[ "$mode" == "--verify" ]]; then
  (cd backend && node -r ts-node/register/transpile-only --test tests/canvas_stage.test.cjs)
  (cd frontend && node --test tests/canvasStage.test.js && npm run build)
fi
docker compose up -d --wait db
logs="$(mktemp -d)"
backend_pid=""
frontend_pid=""
cleanup() {
  status=$?
  for pid in "$frontend_pid" "$backend_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true;wait "$pid" 2>/dev/null || true;fi
  done
  if [[ "$status" -ne 0 && "$status" -ne 130 && "$status" -ne 143 ]]; then
    echo "Canvas demo failed. Local logs: $logs" >&2
    tail -n 20 "$logs/backend.log" "$logs/frontend.log" 2>/dev/null || true
  else rm -rf "$logs";fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
(
  cd frontend
  export MODULE_API_PROXY_TARGET=http://127.0.0.1:4000
  exec ./node_modules/.bin/vite --host 0.0.0.0 --port 5173 --strictPort
) > "$logs/frontend.log" 2>&1 &
frontend_pid=$!
for url in http://127.0.0.1:4000/api/canvas/overview http://127.0.0.1:5173/canvas; do
  ready=0
  for i in $(seq 1 60); do
    kill -0 "$backend_pid" 2>/dev/null && kill -0 "$frontend_pid" 2>/dev/null || break
    if curl --silent --fail --max-time 2 "$url" >/dev/null;then ready=1;break;fi
    sleep 1
  done
  [[ "$ready" -eq 1 ]] || { echo "Service failed readiness: $url" >&2;exit 1; }
done
if [[ "$mode" == "--verify" ]]; then
  python3 -B frontend/scripts/verify_canvas_proxy.py
  echo "ST-005-03: real Canvas staging REST API, frontend proxy and production build passed"
else
  echo "Canvas mock dashboard ready: http://localhost:5173/canvas"
  if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]];then
    echo "Codespace: https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/canvas"
  fi
  echo "Keep port 5173 PRIVATE. Run backend/scripts/sync_canvas_mock.sh in another terminal to refresh staged records."
  wait "$frontend_pid"
fi
