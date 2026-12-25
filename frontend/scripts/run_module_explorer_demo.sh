#!/usr/bin/env bash
# Local-only demo. --verify runs HTTP checks; --acceptance adds browser checks.
set -euo pipefail
mode="${1:-}"
if [[ -n "$mode" && "$mode" != "--verify" && "$mode" != "--acceptance" ]]; then echo "Usage: $0 [--verify|--acceptance]" >&2; exit 1; fi
cd "$(git rev-parse --show-toplevel)"
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing" >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first" >&2; exit 1; }
[[ -x frontend/node_modules/.bin/vite ]] || { echo "Install frontend dependencies first" >&2; exit 1; }

python3 - <<'PY'
import socket
for port in (4000, 8002, 5173):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the existing service yourself before retrying.")
PY

logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
frontend_pid=""
cleanup() {
  status=$?
  for pid in "$frontend_pid" "$backend_pid" "$embedding_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$status" -ne 0 && "$status" -ne 130 && "$status" -ne 143 ]]; then
    echo "Demo startup or verification failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/backend.log" "$logs/frontend.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

docker compose up -d --wait db
"$model_python" -B -m parsing.module_embedding_server > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
(
  cd frontend
  export VITE_MODULE_API_URL=/api MODULE_API_PROXY_TARGET=http://127.0.0.1:4000
  exec ./node_modules/.bin/vite --host 0.0.0.0 --port 5173 --strictPort
) > "$logs/frontend.log" 2>&1 &
frontend_pid=$!

ready() {
  local url="$1" pid="$2"
  for i in $(seq 1 90); do
    kill -0 "$pid" 2>/dev/null || return 1
    if curl --silent --fail --max-time 2 "$url" > /dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
ready "http://127.0.0.1:8002/health" "$embedding_pid"
ready "http://127.0.0.1:4000/api/modules?limit=1" "$backend_pid"
ready "http://127.0.0.1:5173/api/modules?limit=1" "$frontend_pid"

if [[ "$mode" == "--verify" || "$mode" == "--acceptance" ]]; then
  python3 -B frontend/scripts/verify_module_proxy.py
  if [[ "$mode" == "--acceptance" ]]; then
    node frontend/tests/moduleExplorer.browser.cjs online
  fi
  kill "$embedding_pid"
  wait "$embedding_pid" 2>/dev/null || true
  embedding_pid=""
  python3 -B frontend/scripts/verify_module_proxy.py --model-offline
  echo "ST-001-09: real frontend proxy checks passed"
  if [[ "$mode" == "--acceptance" ]]; then
    node frontend/tests/moduleExplorer.browser.cjs offline
    echo "ST-001-10: real browser acceptance checks passed"
  fi
else
  echo "Module Explorer ready: http://localhost:5173/modules"
  if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
    echo "Codespace: https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/modules"
  fi
  echo "Keep port 5173 PRIVATE. Do not forward port 8002. Ctrl+C stops the local demo processes."
  wait "$frontend_pid"
fi
