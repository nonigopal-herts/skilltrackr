-- Read-only, current published synthetic/mock corpus; never query student data.
BEGIN READ ONLY;
WITH eligible AS (
    SELECT id AS module_id, module_code, source_system, title, description
    FROM learning_modules
    WHERE is_published AND source_system IN ('synthetic', 'canvas_mock')
), current_docs AS (
    SELECT m.module_code, m.source_system, m.module_id, d.id AS document_id,
        d.source_key, d.revision, d.content_sha256, d.body_text,
        count(c.id) AS chunk_count,
        count(c.id) FILTER (
            WHERE c.embedding IS NOT NULL
              AND c.embedding_model = 'sentence-transformers/all-MiniLM-L6-v2'
        ) AS embedded_count
    FROM eligible m
    JOIN module_documents d ON d.module_id = m.module_id AND d.is_current
    LEFT JOIN module_chunks c ON c.document_id = d.id
    GROUP BY m.module_code, m.source_system, m.module_id, d.id,
             d.source_key, d.revision, d.content_sha256, d.body_text
)
SELECT jsonb_build_object(
    'modules', COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.module_code, e.module_id)
                         FROM eligible e), '[]'::jsonb),
    'documents', COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.module_code, d.source_key, d.document_id)
                           FROM current_docs d), '[]'::jsonb)
);
COMMIT;
