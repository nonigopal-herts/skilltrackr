-- Export only unembedded chunks of published/current synthetic or mock sources.
-- Use psql -X -qAt to produce one JSON array.
SELECT COALESCE(jsonb_agg(
  jsonb_build_object('chunk_id', c.id, 'document_id', d.id,
    'content', c.content, 'content_sha256', encode(digest(c.content, 'sha256'), 'hex'),
    'document_sha256', d.content_sha256)
  ORDER BY m.source_external_id, d.source_key, c.chunk_index
), '[]'::jsonb)
FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
JOIN learning_modules m ON m.id = d.module_id
WHERE c.embedding IS NULL AND d.is_current AND m.is_published
  AND m.source_system IN ('synthetic', 'canvas_mock');
