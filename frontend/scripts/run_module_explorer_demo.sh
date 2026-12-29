#!/usr/bin/env bash
# Local-only demo, including the integrated educational portfolio.
set -euo pipefail
mode="${1:-}"
case "$mode" in
  ""|--verify|--acceptance|--rag|--rag-verify|--rag-acceptance|--portfolio|--portfolio-acceptance) ;;
  *) echo "Usage: $0 [--verify|--acceptance|--rag|--rag-verify|--rag-acceptance|--portfolio|--portfolio-acceptance]" >&2; exit 1 ;;
esac
rag=0
case "$mode" in --rag|--rag-verify|--rag-acceptance|--portfolio|--portfolio-acceptance) rag=1 ;; esac
cd "$(git rev-parse --show-toplevel)"
legacy=0
case "$mode" in --portfolio|--portfolio-acceptance) legacy=1 ;; esac
if [[ "$legacy" -eq 1 ]]; then
  export UPLOAD_DIR="${UPLOAD_DIR:-$HOME/.local/share/skilltrackr/uploads}"
  export PARSING_URL=http://127.0.0.1:8002
  mkdir -p "$UPLOAD_DIR"
fi
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing" >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first" >&2; exit 1; }
[[ -x frontend/node_modules/.bin/vite ]] || { echo "Install frontend dependencies first" >&2; exit 1; }
if [[ "$legacy" -eq 1 ]]; then
  "$model_python" -c 'import fitz, docx' || { echo "Run bash parsing/install_legacy_dependencies.sh first." >&2; exit 1; }
fi

if [[ "$mode" == "--rag-verify" ]]; then
  (cd frontend && node --test tests/ragAssistant.test.js && npm run build)
fi

if [[ "$mode" == "--rag-acceptance" || "$mode" == "--portfolio-acceptance" ]]; then
  tool_home="$HOME/.cache/skilltrackr-browser-tests"
  if [[ ! -d "$tool_home/node_modules/playwright" || ! -d "$tool_home/browsers" ]]; then
    echo "Browser tooling missing. Run: bash frontend/scripts/install_module_browser_tests.sh" >&2
    exit 1
  fi
fi

if [[ "$mode" == "--portfolio-acceptance" ]]; then
  (cd backend && node --test tests/verified_catalogue.test.cjs)
  (cd frontend && VITE_API_URL=/api VITE_MODULE_API_URL=/api npm run build)
fi
if [[ "$mode" == "--portfolio" || "$mode" == "--portfolio-acceptance" ]]; then
  if [[ -n "${JWT_SECRET:-}" && "${#JWT_SECRET}" -lt 32 ]]; then
    echo "Unset the weak JWT_SECRET or use a strong random secret for the reviewer workflow." >&2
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

ready() {
  local url="$1" pid="$2"
  for i in $(seq 1 180); do
    kill -0 "$pid" 2>/dev/null || return 1
    if curl --silent --fail --max-time 2 "$url" > /dev/null; then return 0; fi
    sleep 1
  done
  return 1
}
docker compose up -d --wait db
embedding_args=()
if [[ "$legacy" -eq 1 ]]; then embedding_args+=(--legacy); fi
"$model_python" -B -m parsing.module_embedding_server "${embedding_args[@]}" > "$logs/embedding.log" 2>&1 &
embedding_pid=$!
echo "Waiting for embedding service..."
ready "http://127.0.0.1:8002/health" "$embedding_pid"
if [[ "$rag" -eq 1 ]]; then
  bash ops/scripts/run_local_llm.sh > "$logs/llm.log" 2>&1 &
  llm_pid=$!
  echo "Waiting for local LLM..."
  ready "http://127.0.0.1:8010/health" "$llm_pid"
fi
MODULE_EMBEDDING_URL=http://127.0.0.1:8002 bash backend/scripts/run_module_explorer_backend.sh > "$logs/backend.log" 2>&1 &
backend_pid=$!
(
  cd frontend
  export VITE_API_URL=/api VITE_MODULE_API_URL=/api MODULE_API_PROXY_TARGET=http://127.0.0.1:4000
  if [[ "$mode" == "--portfolio-acceptance" ]]; then
    exec ./node_modules/.bin/vite preview --host 127.0.0.1 --port 5173 --strictPort
  fi
  exec ./node_modules/.bin/vite --host 0.0.0.0 --port 5173 --strictPort
) > "$logs/frontend.log" 2>&1 &
frontend_pid=$!

ready "http://127.0.0.1:8002/health" "$embedding_pid"
if [[ "$rag" -eq 1 ]]; then ready "http://127.0.0.1:8010/health" "$llm_pid"; fi
ready "http://127.0.0.1:4000/api/modules?limit=1" "$backend_pid"
ready "http://127.0.0.1:5173/api/modules?limit=1" "$frontend_pid"
if [[ "$legacy" -eq 1 ]]; then
  echo "Checking source-checked course and skill catalogue..."
  if [[ "$mode" == "--portfolio-acceptance" ]]; then
    "$model_python" -B frontend/scripts/verify_course_catalogue.py snapshot "$logs/catalogue-before.json"
  fi
  bash backend/scripts/run_module_explorer_backend.sh --seed-catalogue
  if [[ "$mode" == "--portfolio-acceptance" ]]; then
    "$model_python" -B frontend/scripts/verify_course_catalogue.py snapshot "$logs/catalogue-first.json"
    bash backend/scripts/run_module_explorer_backend.sh --seed-catalogue
    "$model_python" -B frontend/scripts/verify_course_catalogue.py verify "$logs/catalogue-before.json" "$logs/catalogue-first.json"
  fi
fi

if [[ "$mode" == "--portfolio-acceptance" ]]; then
  node frontend/tests/portfolio.browser.cjs
  echo "ST-006-01: integrated five-module portfolio acceptance passed"
  "$model_python" -B frontend/scripts/verify_legacy_portfolio.py --browser
elif [[ "$mode" == "--rag-acceptance" ]]; then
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
  if [[ "$mode" == "--portfolio" ]]; then route="/"; fi
  echo "Local demo ready: http://localhost:5173$route"
  if [[ -n "${CODESPACE_NAME:-}" && -n "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-}" ]]; then
    echo "Codespace: https://${CODESPACE_NAME}-5173.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}$route"
  fi
  echo "Keep port 5173 PRIVATE. Do not forward ports 8002 or 8010. Ctrl+C stops the local demo processes."
  wait "$frontend_pid"
fi
