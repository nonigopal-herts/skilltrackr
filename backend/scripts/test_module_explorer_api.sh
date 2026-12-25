#!/usr/bin/env bash
# Start temporary native services, verify, then stop only those processes.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 - <<'PY'
import socket
for port in (4000,8002):
    with socket.socket() as s:
        try:
            s.bind(("127.0.0.1",port))
        except OSError as exc:
            raise SystemExit(f"Port {port} is busy; stop the existing local service yourself: {exc}")
PY
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing" >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend npm dependencies first" >&2; exit 1; }
logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
cleanup() {
  status=$?
  if [[ -n "$backend_pid" ]]; then kill "$backend_pid" 2>/dev/null || true; wait "$backend_pid" 2>/dev/null || true; fi
  if [[ -n "$embedding_pid" ]]; then kill "$embedding_pid" 2>/dev/null || true; wait "$embedding_pid" 2>/dev/null || true; fi
  if [[ "$status" -ne 0 ]]; then
    echo "Integration test failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/backend.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

"$model_python" -B -m parsing.module_embedding_server > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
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
python3 -B backend/scripts/verify_module_explorer_api.py
