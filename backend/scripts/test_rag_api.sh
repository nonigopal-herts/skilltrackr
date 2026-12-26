#!/usr/bin/env bash
# Start temporary native services and stop only processes owned by this test.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing." >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first." >&2; exit 1; }
(cd backend && node -r ts-node/register/transpile-only --test tests/rag_assistant.test.cjs)
python3 - <<'PY'
import socket
for port in (4000, 8002, 8010):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the existing service yourself before retrying.")
PY
docker compose up -d --wait db
logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
llm_pid=""
cleanup() {
  status=$?
  for pid in "$backend_pid" "$llm_pid" "$embedding_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$status" -ne 0 ]]; then
    echo "RAG integration failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/llm.log" "$logs/backend.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ready() {
  local url="$1" pid="$2"
  for i in $(seq 1 120); do
    kill -0 "$pid" 2>/dev/null || break
    if curl --silent --fail --max-time 2 "$url" >/dev/null; then return; fi
    sleep 1
  done
  echo "Service did not reach readiness: $url" >&2
  return 1
}
"$model_python" -B -m parsing.module_embedding_server > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
bash ops/scripts/run_local_llm.sh > "$logs/llm.log" 2>&1 &
llm_pid=$!
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
ready http://127.0.0.1:8002/health "$embedding_pid"
ready http://127.0.0.1:8010/health "$llm_pid"
ready 'http://127.0.0.1:4000/api/modules?limit=1' "$backend_pid"
python3 -B backend/scripts/verify_rag_api.py
kill "$llm_pid"
wait "$llm_pid" 2>/dev/null || true
llm_pid=""
python3 -B backend/scripts/verify_rag_api.py --model-offline
echo "ST-002-04: real RAG API integration checks passed"
