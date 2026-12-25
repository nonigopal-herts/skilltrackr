"""Read the local archive export from stdin and emit a transactional SQL import.

No database credentials, network access, or third-party packages are required.
"""
import base64
import hashlib
import json
import sys
import uuid

from .module_chunking import chunk_text

MAX_INPUT_CHARS = 4_000_000
MAX_DOCUMENTS = 200
MAX_DOCUMENT_CHARS = 50_000


def make_payload(documents: object) -> list[dict]:
    if not isinstance(documents, list) or not 1 <= len(documents) <= MAX_DOCUMENTS:
        raise ValueError("expected 1–200 approved documents")
    seen: set[str] = set()
    payload = []
    for item in documents:
        if not isinstance(item, dict):
            raise ValueError("invalid document")
        document_id = item.get("document_id")
        body = item.get("body_text")
        expected_hash = item.get("content_sha256")
        if not isinstance(document_id, str):
            raise ValueError("invalid document ID")
        if str(uuid.UUID(document_id)) != document_id or document_id in seen:
            raise ValueError("noncanonical or duplicate document ID")
        seen.add(document_id)
        if (not isinstance(body, str) or not body.strip() or "\x00" in body
                or len(body) > MAX_DOCUMENT_CHARS):
            raise ValueError("invalid document body")
        if hashlib.sha256(body.encode("utf-8")).hexdigest() != expected_hash:
            raise ValueError("document hash mismatch")
        chunks = chunk_text(body)
        if not chunks:
            raise ValueError("document contains no searchable text")
        payload.append({
            "document_id": document_id,
            "content_sha256": expected_hash,
            "chunks": [{"chunk_index": index, "content": content}
                       for index, content in enumerate(chunks)],
        })
    return payload


def build_sql(documents: object) -> str:
    # Encode structured data into a restricted alphabet, never concatenate
    # untrusted text into executable SQL.
    payload = make_payload(documents)
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False).encode("utf-8")).decode("ascii")
    return f"""-- ST-001-03: execute using psql -1 -v ON_ERROR_STOP=1
SELECT pg_advisory_xact_lock(72810001);
CREATE TEMP TABLE st_chunk_source ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset(
  convert_from(decode('{encoded}', 'base64'), 'UTF8')::jsonb
) AS s(document_id uuid, content_sha256 text, chunks jsonb);
CREATE TEMP TABLE st_chunk_fixture ON COMMIT DROP AS
SELECT s.document_id, c.chunk_index, c.content
FROM st_chunk_source s
CROSS JOIN LATERAL jsonb_to_recordset(s.chunks) AS c(chunk_index integer, content text);
DO $check$
BEGIN
  IF EXISTS (
    SELECT 1 FROM st_chunk_source s
    LEFT JOIN module_documents d ON d.id = s.document_id
    LEFT JOIN learning_modules m ON m.id = d.module_id
    WHERE d.id IS NULL OR NOT d.is_current OR NOT m.is_published
      OR m.source_system NOT IN ('synthetic','canvas_mock')
      OR d.content_sha256 IS DISTINCT FROM s.content_sha256
  ) THEN RAISE EXCEPTION 'Source missing, stale or not approved'; END IF;
  -- Never replace a different existing chunk set silently: this would
  -- invalidate its citations and possibly reuse stale embeddings.
  IF EXISTS (
    SELECT 1 FROM st_chunk_source s
    WHERE EXISTS (SELECT 1 FROM module_chunks c WHERE c.document_id = s.document_id)
      AND (
        (SELECT COUNT(*) FROM module_chunks c WHERE c.document_id = s.document_id)
          <> (SELECT COUNT(*) FROM st_chunk_fixture f WHERE f.document_id = s.document_id)
        OR EXISTS (
          SELECT 1 FROM st_chunk_fixture f
          LEFT JOIN module_chunks c ON c.document_id = f.document_id AND c.chunk_index = f.chunk_index
          WHERE f.document_id = s.document_id AND (c.id IS NULL OR c.content IS DISTINCT FROM f.content)
        )
      )
  ) THEN RAISE EXCEPTION 'Existing chunks differ; use a reviewed revision/rechunk plan'; END IF;
END;
$check$;
INSERT INTO module_chunks (document_id, chunk_index, content)
SELECT document_id, chunk_index, content FROM st_chunk_fixture
ON CONFLICT (document_id, chunk_index) DO NOTHING;
SELECT COUNT(*) AS documents_processed FROM st_chunk_source;
SELECT COUNT(*) AS expected_chunks FROM st_chunk_fixture;
"""


def main() -> int:
    try:
        raw = sys.stdin.read(MAX_INPUT_CHARS + 1)
        if len(raw) > MAX_INPUT_CHARS:
            raise ValueError("input too large")
        sql = build_sql(json.loads(raw))
        sys.stdout.write(sql)
        return 0
    except (ValueError, TypeError, UnicodeError) as error:
        print(f"Chunk import refused: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
