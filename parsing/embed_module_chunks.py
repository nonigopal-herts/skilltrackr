"""Read scoped archive chunks as JSON and emit validated embedding import SQL."""
import base64
from contextlib import redirect_stdout
import hashlib
import json
import re
import sys
import uuid

from .module_embeddings import MODEL_NAME, encode_texts

MAX_INPUT_CHARS = 4_000_000
MAX_CHUNKS = 300


def checked_uuid(value: object) -> str:
    if not isinstance(value, str) or str(uuid.UUID(value)) != value:
        raise ValueError("invalid or noncanonical UUID")
    return value


def validate_records(records: object) -> list[dict]:
    if not isinstance(records, list) or len(records) > MAX_CHUNKS:
        raise ValueError("expected an array of up to 300 chunks")
    seen = set()
    validated = []
    for item in records:
        if not isinstance(item, dict):
            raise ValueError("invalid chunk record")
        chunk_id = checked_uuid(item.get("chunk_id"))
        document_id = checked_uuid(item.get("document_id"))
        if chunk_id in seen:
            raise ValueError("duplicate chunk ID")
        seen.add(chunk_id)
        content = item.get("content")
        document_hash = item.get("document_sha256")
        content_hash = item.get("content_sha256")
        if (not isinstance(content, str) or not content.strip() or "\x00" in content
                or len(content) > 50_000):
            raise ValueError("invalid chunk content")
        if hashlib.sha256(content.encode("utf-8")).hexdigest() != content_hash:
            raise ValueError("chunk content hash mismatch")
        if not isinstance(document_hash, str) or not re.fullmatch(r"[0-9a-f]{64}", document_hash):
            raise ValueError("invalid document hash")
        validated.append({"chunk_id": chunk_id, "document_id": document_id,
                          "content": content, "content_sha256": content_hash,
                          "document_sha256": document_hash})
    return validated


def make_payload(records: object, model=None) -> list[dict]:
    checked = validate_records(records)
    if not checked:
        return []
    embeddings = encode_texts([r["content"] for r in checked], model)
    return [{key: record[key] for key in ("chunk_id", "document_id", "content_sha256",
                                           "document_sha256")} | result
            for record, result in zip(checked, embeddings)]


def build_sql(records: object, model=None) -> str:
    payload = make_payload(records, model)
    # Transport only identifiers, hashes, token counts and vectors; never
    # interpolate source text in executable SQL.
    encoded = base64.b64encode(json.dumps(payload, allow_nan=False).encode("utf-8")).decode("ascii")
    return f"""-- ST-001-04: execute using psql -1 -v ON_ERROR_STOP=1
SELECT pg_advisory_xact_lock(72810001);
CREATE TEMP TABLE st_embedding_fixture ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset(
  convert_from(decode('{encoded}', 'base64'), 'UTF8')::jsonb
) AS f(chunk_id uuid, document_id uuid, content_sha256 text, document_sha256 text,
       token_count integer, embedding jsonb);
DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM st_embedding_fixture f
    LEFT JOIN module_chunks c ON c.id = f.chunk_id AND c.document_id = f.document_id
    LEFT JOIN module_documents d ON d.id = c.document_id
    LEFT JOIN learning_modules m ON m.id = d.module_id
    WHERE c.id IS NULL OR d.id IS NULL OR m.id IS NULL
      OR NOT d.is_current OR NOT m.is_published
      OR m.source_system NOT IN ('synthetic','canvas_mock')
      OR encode(digest(c.content, 'sha256'), 'hex') IS DISTINCT FROM f.content_sha256
      OR d.content_sha256 IS DISTINCT FROM f.document_sha256
      OR (c.embedding IS NOT NULL AND
         (c.embedding_model IS DISTINCT FROM '{MODEL_NAME}'
          OR c.token_count IS DISTINCT FROM f.token_count))
  ) THEN RAISE EXCEPTION 'Source stale, unapproved, or incompatible existing embedding'; END IF;
END;
$check$;
UPDATE module_chunks c SET
  embedding = f.embedding::text::vector(384),
  embedding_model = '{MODEL_NAME}',
  token_count = f.token_count
FROM st_embedding_fixture f
WHERE c.id = f.chunk_id AND c.embedding IS NULL;
SELECT COUNT(*) AS embeddings_processed FROM st_embedding_fixture;
"""


def main() -> int:
    try:
        raw = sys.stdin.read(MAX_INPUT_CHARS + 1)
        if len(raw) > MAX_INPUT_CHARS:
            raise ValueError("embedding input too large")
        # Keep model-library messages out of the machine-readable SQL stream.
        with redirect_stdout(sys.stderr):
            sql = build_sql(json.loads(raw))
        sys.stdout.write(sql)
        return 0
    except (ValueError, TypeError, UnicodeError, RuntimeError, OSError, ImportError) as error:
        print(f"Embedding import refused: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
