#!/usr/bin/env bash
# Local-only demo. --rag-acceptance exercises the real RAG UI in Chromium.
set -euo pipefail
mode="${1:-}"
case "$mode" in
  ""|--verify|--acceptance|--rag|--rag-verify|--rag-acceptance) ;;
  *) echo "Usage: $0 [--verify|--acceptance|--rag|--rag-verify|--rag-acceptance]" >&2; exit 1 ;;
esac
rag=0
if [[ "$mode" == "--rag" || "$mode" == "--rag-verify" || "$mode" == "--rag-acceptance" ]]; then rag=1; fi
cd "$(git rev-parse --show-toplevel)"
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing" >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first" >&2; exit 1; }
[[ -x frontend/node_modules/.bin/vite ]] || { echo "Install frontend dependencies first" >&2; exit 1; }

if [[ "$mode" == "--rag-verify" ]]; then
  (cd frontend && node --test tests/ragAssistant.test.js && npm run build)
fi

if [[ "$mode" == "--rag-acceptance" ]]; then
  tool_home="$HOME/.cache/skilltrackr-browser-tests"
  if [[ ! -d "$tool_home/node_modules/playwright" || ! -d "$tool_home/browsers" ]]; then
    echo "Browser tooling missing. Run: bash frontend/scripts/install_module_browser_tests.sh" >&2
    exit 1
  fi
fi

python3 - "$rag" <<'PY'
import socket, sys
ports = (4000, 8002, 5173, 8010) if sys.argv[1] == "1" else (4000, 8002, 5173)
for port in ports:
    with socket.socket() as s:
        s.settimeout(1)
        if s.connect_ex(("127.0.0.1", port)) == 0:
            raise SystemExit(f"Port {port} is busy. Stop the existing service yourself before retrying.")
PY

logs="$(mktemp -d)"
embedding_pid=""
backend_pid=""
frontend_pid=""
llm_pid=""
cleanup() {
  status=$?
  for pid in "$frontend_pid" "$backend_pid" "$llm_pid" "$embedding_pid"; do
    if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  done
  if [[ "$status" -ne 0 && "$status" -ne 130 && "$status" -ne 143 ]]; then
    echo "Demo startup or verification failed. Local logs: $logs" >&2
    tail -n 15 "$logs/embedding.log" "$logs/backend.log" "$logs/frontend.log" "$logs/llm.log" 2>/dev/null || true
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
if [[ "$rag" -eq 1 ]]; then
  bash ops/scripts/run_local_llm.sh > "$logs/llm.log" 2>&1 &
  llm_pid=$!
fi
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
if [[ "$rag" -eq 1 ]]; then ready "http://127.0.0.1:8010/health" "$llm_pid"; fi
ready "http://127.0.0.1:4000/api/modules?limit=1" "$backend_pid"
ready "http://127.0.0.1:5173/api/modules?limit=1" "$frontend_pid"

if [[ "$mode" == "--rag-acceptance" ]]; then
  node frontend/tests/ragAssistant.browser.cjs online
  kill "$llm_pid"
  wait "$llm_pid" 2>/dev/null || true
  llm_pid=""
  node frontend/tests/ragAssistant.browser.cjs llm-offline
  kill "$embedding_pid"
  wait "$embedding_pid" 2>/dev/null || true
  embedding_pid=""
  node frontend/tests/ragAssistant.browser.cjs embedding-offline
  echo "ST-002-06: real RAG browser acceptance checks passed"
elif [[ "$mode" == "--rag-verify" ]]; then
  python3 -B -m frontend.scripts.verify_rag_proxy
  kill "$llm_pid"
  wait "$llm_pid" 2>/dev/null || true
  llm_pid=""
  python3 -B -m frontend.scripts.verify_rag_proxy --model-offline
  echo "ST-002-05: real RAG frontend proxy checks passed"
elif [[ "$mode" == "--verify" || "$mode" == "--acceptance" ]]; then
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
  route="/modules"
  if [[ "$rag" -eq 1 ]]; then route="/assistant"; fi
  echo "Local demo ready: http://localhost:5173$route"
  if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
    echo "Codespace: https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}$route"
  fi
  echo "Keep port 5173 PRIVATE. Do not forward ports 8002 or 8010. Ctrl+C stops the local demo processes."
  wait "$frontend_pid"
fi
