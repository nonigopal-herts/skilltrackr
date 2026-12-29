#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest evaluation.tests.test_review evaluation.tests.test_technical_review evaluation.tests.test_quote_comparison -v
python3 -B -m evaluation.review_rag \
  --report evaluation/reports/rag-technical-v2-quote-refined.json \
  --dataset evaluation/datasets/skilltrackr-technical-v2.json \
  --review evaluation/reviews/rag-technical-v2-quote-refined-assisted.json \
  --output evaluation/reports/rag-technical-v2-quote-refined-quality.json
python3 -B -m evaluation.compare_rag_quotes
python3 -B -m evaluation.compare_rag_quotes --check
echo "ST-008-03: paired quotation quality comparison validated (human review pending)"
