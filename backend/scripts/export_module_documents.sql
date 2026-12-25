-- Export approved synthetic/mock content only. Run psql -X -qAt.
SELECT COALESCE(jsonb_agg(
  jsonb_build_object('document_id', d.id, 'content_sha256', d.content_sha256,
                     'body_text', d.body_text)
  ORDER BY m.source_external_id, d.source_key, d.revision
), '[]'::jsonb)
FROM module_documents d
JOIN learning_modules m ON m.id = d.module_id
WHERE d.is_current AND m.is_published
  AND m.source_system IN ('synthetic', 'canvas_mock');
