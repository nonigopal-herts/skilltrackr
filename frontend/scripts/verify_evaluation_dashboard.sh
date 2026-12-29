#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest discover -s evaluation/tests -p "test_dashboard*.py" -v
python3 -B -m evaluation.build_dashboard --check
python3 -B -m evaluation.build_dashboard --dataset-version 2.0.0 --check
python3 -B -m evaluation.build_quote_comparison_dashboard --check
node --test frontend/tests/evaluationDashboard.test.js
cd frontend
if [[ ! -d node_modules ]]; then
  echo "Install existing frontend dependencies with npm install in frontend first." >&2
  exit 1
fi
npm run build
echo "ST-003-05: real report snapshot, frontend tests and production build passed"
