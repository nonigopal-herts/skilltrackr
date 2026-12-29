#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest evaluation.tests.test_review evaluation.tests.test_technical_review -v
python3 -B -m evaluation.review_rag \
  --report evaluation/reports/rag-technical-v2.json \
  --dataset evaluation/datasets/skilltrackr-technical-v2.json \
  --review evaluation/reviews/rag-technical-v2-assisted.json \
  --output evaluation/reports/rag-technical-v2-quality.json
echo "ST-007-03: technical semantic review validated (human review pending)"
