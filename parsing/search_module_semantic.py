"""Generate read-only semantic search SQL for a local natural-language query."""
import argparse
from contextlib import redirect_stdout
import json
import sys

from .module_embeddings import encode_texts, validate_vector


def build_sql(query: str, limit: int = 5, model=None) -> str:
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 300 or "\x00" in query:
        raise ValueError("query must contain 1–300 characters")
    if type(limit) is not int or not 1 <= limit <= 50:
        raise ValueError("limit must be 1–50")
    result = encode_texts([query.strip()], model)[0]
    vector = validate_vector(result["embedding"])
    literal = json.dumps(vector, allow_nan=False, separators=(",", ":"))
    # Only verified finite numeric values and bounded integer reach SQL.
    return f"""BEGIN READ ONLY;
SELECT module_code, title, round(semantic_score::numeric, 4) AS semantic_score,
       left(excerpt, 120) AS evidence
FROM search_module_semantic('{literal}'::vector, {limit});
COMMIT;
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query")
    parser.add_argument("--limit", type=int, default=5)
    args = parser.parse_args()
    try:
        with redirect_stdout(sys.stderr):
            sql = build_sql(args.query, args.limit)
        sys.stdout.write(sql)
        return 0
    except (ValueError, RuntimeError, OSError, ImportError) as error:
        print(f"Semantic search refused: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
