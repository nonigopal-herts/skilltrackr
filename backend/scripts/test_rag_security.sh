#!/usr/bin/env bash
# Run deterministic security regressions and real API source-isolation checks.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
(cd backend && node -r ts-node/register/transpile-only --test tests/rag_grounding.test.cjs tests/local_rag_model.test.cjs tests/rag_assistant.test.cjs tests/rag_security.test.cjs tests/rag_quote_selection.test.cjs)
(cd frontend && node --test tests/ragAssistant.test.js && npm run build)
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" && -x backend/node_modules/.bin/ts-node ]] || {
  echo "Existing local embedding environment and backend dependencies are required." >&2; exit 1;
}
python3 - <<'PY'
import socket
for port in (4000,8002,8010):
    with socket.socket() as sock:
        sock.settimeout(1)
        if sock.connect_ex(("127.0.0.1",port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the existing service yourself.")
PY
docker compose up -d --wait db
logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
cleanup() {
  rc=$?
  for pid in "$backend_pid" "$embedding_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$rc" -ne 0 ]]; then
    echo "RAG security checks failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/backend.log" 2>/dev/null || true
  else
    rm -rf "$logs"
    echo "ST-006-02: RAG safety regressions and real source isolation passed"
  fi
  trap - EXIT
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
ready(){
  for i in $(seq 1 180); do
    kill -0 "$2" 2>/dev/null || break
    if curl --silent --fail --max-time 2 "$1" >/dev/null; then return 0; fi
    sleep 1
  done
  echo "Service readiness failed: $1" >&2
  return 1
}
"$model_python" -u -B -m parsing.module_embedding_server > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
ready http://127.0.0.1:8002/health "$embedding_pid"
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
ready 'http://127.0.0.1:4000/api/modules?limit=1' "$backend_pid"
python3 -B backend/scripts/verify_rag_security.py
