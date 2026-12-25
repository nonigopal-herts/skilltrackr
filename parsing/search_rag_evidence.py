"""Generate read-only chunk-level evidence search SQL with the local model."""
import argparse
import base64
from contextlib import redirect_stdout
import json
import sys
from uuid import UUID

from .module_embeddings import encode_texts, validate_vector


def build_sql(query: str, limit: int = 6, module_id: str | None = None, model=None, *, as_json: bool = False) -> str:
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 300 or "\x00" in query:
        raise ValueError("query must contain 1–300 characters")
    if type(limit) is not int or not 1 <= limit <= 12:
        raise ValueError("limit must be 1–12")
    if module_id is not None:
        if not isinstance(module_id, str):
            raise ValueError("module ID must be a UUID")
        module_id = str(UUID(module_id))
    scope = f"'{module_id}'::uuid" if module_id is not None else "NULL::uuid"
    query = query.strip()
    result = encode_texts([query], model)[0]
    vector = json.dumps(validate_vector(result["embedding"]), allow_nan=False, separators=(",", ":"))
    encoded = base64.b64encode(query.encode("utf-8")).decode("ascii")
    if as_json:
        return f"""BEGIN READ ONLY;
SELECT COALESCE(json_agg(e ORDER BY e.hybrid_score DESC, e.module_code, e.document_id,
                         e.chunk_index, e.chunk_id), '[]'::json)
FROM search_module_evidence(convert_from(decode('{encoded}', 'base64'), 'UTF8'),
                            '{vector}'::vector, {limit}, {scope}) e;
COMMIT;
"""
    return f"""BEGIN READ ONLY;
SELECT module_code, document_title, document_revision, chunk_index,
       keyword_rank, semantic_rank, round(hybrid_score::numeric, 6) AS hybrid_score,
       left(excerpt, 140) AS evidence
FROM search_module_evidence(convert_from(decode('{encoded}', 'base64'), 'UTF8'),
                            '{vector}'::vector, {limit}, {scope});
COMMIT;
"""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query")
    parser.add_argument("--limit", type=int, default=6)
    parser.add_argument("--module-id")
    parser.add_argument("--json", action="store_true", help="emit SQL returning full evidence JSON")
    args = parser.parse_args()
    try:
        with redirect_stdout(sys.stderr):
            sql = build_sql(args.query, args.limit, args.module_id, as_json=args.json)
        sys.stdout.write(sql)
        return 0
    except (ValueError, RuntimeError, OSError, ImportError) as error:
        print(f"Evidence search refused: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
