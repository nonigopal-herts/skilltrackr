-- Verify chunk coverage, continuity, size and grounded source text.
BEGIN READ ONLY;
DO $test$
DECLARE
  doc_count integer;
  chunk_count integer;
BEGIN
  SELECT COUNT(*) INTO doc_count
  FROM module_documents d JOIN learning_modules m ON m.id = d.module_id
  WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
    AND m.source_external_id IN (
      SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
    );
  IF doc_count <> 30 THEN RAISE EXCEPTION 'Expected 30 source documents, got %', doc_count; END IF;
  IF EXISTS (
    SELECT 1 FROM module_documents d JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
      AND m.source_external_id IN (
        SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
      )
      AND (NOT EXISTS (SELECT 1 FROM module_chunks c WHERE c.document_id = d.id)
        OR (SELECT MIN(c.chunk_index) FROM module_chunks c WHERE c.document_id = d.id) <> 0
        OR (SELECT MAX(c.chunk_index) + 1 FROM module_chunks c WHERE c.document_id = d.id)
            <> (SELECT COUNT(*) FROM module_chunks c WHERE c.document_id = d.id))
  ) THEN RAISE EXCEPTION 'Missing or non-contiguous chunk indexes'; END IF;
  IF EXISTS (
    SELECT 1 FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
      JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
      AND m.source_external_id IN (
        SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
      )
      AND (cardinality(regexp_split_to_array(c.content, ' ')) > 55
        OR strpos(regexp_replace(d.body_text, '[[:space:]]+', ' ', 'g'), c.content) = 0)
  ) THEN RAISE EXCEPTION 'Chunk exceeds word limit or is not grounded in original text'; END IF;
  SELECT COUNT(*) INTO chunk_count
    FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
      AND m.source_external_id IN (
        SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
      );
  RAISE NOTICE 'ST-001-03: % source documents / % chunks; schema checks passed',
    doc_count, chunk_count;
END;
$test$;
ROLLBACK;
