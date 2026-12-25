#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing." >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first." >&2; exit 1; }

(cd backend && node -r ts-node/register/transpile-only --test tests/local_rag_model.test.cjs)
python3 - <<'PY'
import socket
with socket.socket() as s:
    s.settimeout(1)
    if s.connect_ex(("127.0.0.1",8010))==0:
        raise SystemExit("Port 8010 is busy. Stop the previous local LLM service yourself.")
PY
logs="$(mktemp -d)"
pid=""
cleanup() {
  status=$?
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  if [[ "$status" -ne 0 ]]; then
    echo "Local LLM test failed. Log: $logs/llm.log" >&2
    tail -n 20 "$logs/llm.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
bash ops/scripts/run_local_llm.sh > "$logs/llm.log" 2>&1 &
pid=$!
ready=0
for i in $(seq 1 120); do
  kill -0 "$pid" 2>/dev/null || break
  if curl --silent --fail --max-time 2 http://127.0.0.1:8010/health > /dev/null; then ready=1; break; fi
  sleep 1
done
[[ "$ready" -eq 1 ]] || { echo "Local LLM failed to reach readiness." >&2; exit 1; }
run_sample() {
  local expected="$1" question="$2"
  "$model_python" -B -m parsing.search_rag_evidence "$question" --limit 6 --json |
    docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' |
    (cd backend && node -r ts-node/register/transpile-only scripts/verify_local_rag_model.cjs "$expected" "$question")
}
run_sample answered "How can I find relevant passages and ground answers in cited evidence?"
run_sample abstain "What is the orbital period of Neptune around the Sun?"
echo "ST-002-03: local generative RAG checks passed"
