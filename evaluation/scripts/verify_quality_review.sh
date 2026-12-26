#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
python3 -B -m unittest discover -s evaluation/tests -p test_review.py -v
python3 -B -m evaluation.review_rag --output evaluation/reports/rag-v1-quality.json
echo "ST-003-04: AI-assisted semantic review validated (human review pending)"
