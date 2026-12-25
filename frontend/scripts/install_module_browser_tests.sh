#!/usr/bin/env bash
# Explicit opt-in: install developer-only browser tooling outside the repository.
set -euo pipefail
tool_home="$HOME/.cache/skilltrackr-browser-tests"
mkdir -p "$tool_home"
available_kb="$(df -Pk "$tool_home" | awk 'END {print $4}')"
if [[ ! "$available_kb" =~ ^[0-9]+$ ]] || (( available_kb < 1048576 )); then
  echo "At least 1 GiB free disk space is recommended for the headless browser tools." >&2
  exit 1
fi
export PLAYWRIGHT_BROWSERS_PATH="$tool_home/browsers"
npm install --prefix "$tool_home" --no-package-lock --no-audit --no-fund --save-exact playwright@1.56.1
node "$tool_home/node_modules/playwright/cli.js" install --only-shell chromium
node - "$tool_home" <<'JS'
const path = require('node:path');
const { chromium } = require(path.join(process.argv[2], 'node_modules/playwright'));
(async () => {
  const browser = await chromium.launch({ headless: true });
  await browser.close();
  console.log('Browser test tooling: READY');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
JS
