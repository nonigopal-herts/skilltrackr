-- Read-only independent citation identity snapshot for approved current sources.
BEGIN READ ONLY;
SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'document_id', d.id, 'chunk_id', c.id, 'chunk_index', c.chunk_index, 'excerpt', c.content
) ORDER BY m.module_code, d.source_key, c.chunk_index, c.id), '[]'::jsonb)
FROM module_chunks c
JOIN module_documents d ON d.id = c.document_id AND d.is_current
JOIN learning_modules m ON m.id = d.module_id AND m.is_published
WHERE m.source_system IN ('synthetic', 'canvas_mock');
COMMIT;
