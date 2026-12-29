#!/usr/bin/env bash
# Reuse the current embedding environment and preserve installed package versions.
set -euo pipefail
python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$python" ]] || { echo "Existing embedding environment is missing." >&2; exit 1; }
if "$python" -c 'import fitz, docx' >/dev/null 2>&1; then
  echo "PDF/DOCX dependencies already available."
else
  constraints=$(mktemp)
  trap 'rm -f "$constraints"' EXIT
  "$python" -m pip freeze > "$constraints"
  "$python" -m pip install --only-binary=:all: --constraint "$constraints" "PyMuPDF>=1.24,<2" "python-docx>=1.1,<2"
fi
"$python" -m pip check
"$python" -c 'import fitz, docx; print("Shared PDF/DOCX dependencies ready.")'
