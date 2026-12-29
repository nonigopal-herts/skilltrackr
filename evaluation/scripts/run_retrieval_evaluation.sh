#!/usr/bin/env bash
# Measure the real local search API; publish a report only after full verification.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
report_name="${1:-retrieval-v1.json}"
if [[ ! "$report_name" =~ ^retrieval-[a-zA-Z0-9._-]+\.json$ ]]; then
  echo "Use a retrieval-*.json basename, e.g. retrieval-run2.json." >&2
  exit 1
fi
dataset="${2:-evaluation/datasets/skilltrackr-v1.json}"
[[ "$#" -le 2 && -f "$dataset" ]] || {
  echo "Usage: $0 [report-name.json] [dataset-path.json]" >&2
  exit 1
}
report="evaluation/reports/$report_name"
if [[ -e "$report" ]]; then
  echo "Report already exists. Use another name: $0 retrieval-run2.json" >&2
  exit 1
fi
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing." >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first." >&2; exit 1; }
python3 -B -m unittest discover -s evaluation/tests -p 'test_retrieval.py' -v
python3 - <<'PY'
import socket
for port in (4000, 8002):
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the previous local service yourself.")
PY

docker compose up -d --wait db
logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
cleanup() {
  status=$?
  for pid in "$backend_pid" "$embedding_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$status" -ne 0 ]]; then
    echo "Retrieval benchmark failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/backend.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

ready() {
  local url="$1" pid="$2"
  for i in $(seq 1 180); do
    kill -0 "$pid" 2>/dev/null || break
    if curl --silent --fail --max-time 2 "$url" > /dev/null; then return; fi
    sleep 1
  done
  echo "Service did not reach readiness: $url" >&2
  return 1
}

"$model_python" -u -B -m parsing.module_embedding_server > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
echo "Waiting for embedding service..."
ready "http://127.0.0.1:8002/health" "$embedding_pid"
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
ready "http://127.0.0.1:4000/api/modules?limit=1" "$backend_pid"

snapshot() {
  docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < evaluation/scripts/export_catalogue.sql
}
snapshot > "$logs/catalogue-before.json"
python3 -B -m evaluation.validate_dataset --dataset "$dataset" --catalogue-stdin < "$logs/catalogue-before.json"
python3 -B -m evaluation.run_retrieval --dataset "$dataset" --snapshot "$logs/catalogue-before.json" --output "$logs/report.json"
snapshot > "$logs/catalogue-after.json"
cmp -s "$logs/catalogue-before.json" "$logs/catalogue-after.json" || {
  echo "Catalogue changed during benchmarking. Report not published." >&2
  exit 1
}
mkdir -p evaluation/reports
# Exclusive creation prevents overwriting any earlier benchmark evidence.
(set -o noclobber; cat "$logs/report.json" > "$report")
echo "Corpus unchanged before/after: PASS"
echo "Actual benchmark report: $report"
echo "ST-003-02: real retrieval benchmark passed"
