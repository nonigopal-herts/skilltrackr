#!/usr/bin/env bash
# Runs the production bundle in a loopback-only preview. No database or model services.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
tool_home="$HOME/.cache/skilltrackr-browser-tests"
[[ -d "$tool_home/node_modules/playwright" && -d "$tool_home/browsers" ]] || {
  echo "Browser tooling missing. Run: bash frontend/scripts/install_module_browser_tests.sh" >&2
  exit 1
}
[[ -x frontend/node_modules/.bin/vite ]] || { echo "Install existing frontend dependencies first." >&2; exit 1; }
python3 - <<'PY'
import socket
with socket.socket() as s:
    s.settimeout(1)
    if s.connect_ex(("127.0.0.1", 4173)) == 0:
        raise SystemExit("Port 4173 is busy; stop that service yourself before retrying.")
PY
bash frontend/scripts/verify_evaluation_dashboard.sh
logs="$(mktemp -d)"
preview_pid=""
cleanup() {
  status=$?
  if [[ -n "$preview_pid" ]]; then
    kill "$preview_pid" 2>/dev/null || true
    wait "$preview_pid" 2>/dev/null || true
  fi
  if [[ "$status" -ne 0 ]]; then
    echo "Evaluation browser acceptance failed. Preview logs: $logs" >&2
    tail -n 20 "$logs/preview.log" 2>/dev/null || true
  else
    rm -rf "$logs"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
(
  cd frontend
  exec ./node_modules/.bin/vite preview --host 127.0.0.1 --port 4173 --strictPort
) > "$logs/preview.log" 2>&1 &
preview_pid=$!
ready=0
for i in $(seq 1 40); do
  kill -0 "$preview_pid" 2>/dev/null || break
  if curl --silent --fail --max-time 2 http://127.0.0.1:4173/evaluation >/dev/null; then
    ready=1
    break
  fi
  sleep 1
done
[[ "$ready" -eq 1 ]] || { echo "Production preview failed to start." >&2; exit 1; }
node frontend/tests/evaluationDashboard.browser.cjs
echo "ST-003-06: real evaluation dashboard browser acceptance checks passed"
echo "ST-007-04: dual-dataset evaluation dashboard browser acceptance passed"
echo "ST-008-04: interactive quotation comparison browser acceptance passed"
