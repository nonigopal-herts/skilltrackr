#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
model_python="$HOME/.venvs/skilltrackr-embeddings/bin/python"
[[ -x "$model_python" ]] || { echo "Embedding virtual environment is missing" >&2; exit 1; }
[[ -x backend/node_modules/.bin/ts-node ]] || { echo "Install backend dependencies first" >&2; exit 1; }
(cd backend && node -r ts-node/register/transpile-only --test tests/rag_grounding.test.cjs)
python3 -B -m unittest discover -s parsing/tests -p 'test_rag_evidence*.py' -q
run_sample() {
  local expected="$1" question="$2"
  "$model_python" -B -m parsing.search_rag_evidence "$question" --limit 6 --json |
    docker compose exec -T db sh -c 'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' |
    (cd backend && node -r ts-node/register/transpile-only scripts/verify_rag_context.cjs "$expected" "$question")
}
run_sample ready "How can I find relevant passages and ground answers in cited evidence?"
run_sample abstain "What is the orbital period of Neptune around the Sun?"
echo "ST-002-02: context assembly and citation validation checks passed"
