BEGIN;
DO $test$
DECLARE
  q vector;
  draft_id uuid;
  old_id uuid;
  document_test uuid;
BEGIN
  SELECT c.embedding INTO q FROM module_chunks c
    JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE m.module_code = 'ST106' AND d.is_current AND c.embedding IS NOT NULL
    ORDER BY d.source_key, c.chunk_index LIMIT 1;
  IF q IS NULL THEN RAISE EXCEPTION 'Missing ST106 fixture embedding'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM search_module_semantic(q, 1)
    WHERE module_code = 'ST106' AND semantic_score > 0.999
      AND chunk_id IS NOT NULL AND document_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Expected self-match for ST106'; END IF;
  IF (SELECT COUNT(*) FROM search_module_semantic(q, 3)) <> 3 THEN
    RAISE EXCEPTION 'Expected three results'; END IF;
  IF EXISTS (
    SELECT module_id FROM search_module_semantic(q, 50)
    GROUP BY module_id HAVING COUNT(*) > 1
  ) THEN RAISE EXCEPTION 'Duplicate modules'; END IF;
  IF EXISTS (SELECT 1 FROM search_module_semantic(NULL::vector))
    OR EXISTS (SELECT 1 FROM search_module_semantic('[1,0]'::vector))
    OR EXISTS (SELECT 1 FROM search_module_semantic(array_fill(0::real, ARRAY[384])::vector))
  THEN RAISE EXCEPTION 'Invalid query vector accepted'; END IF;

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'semantic-draft-' || gen_random_uuid()::text, 'TESTDRAFT', 'Draft', FALSE)
  RETURNING id INTO draft_id;
  INSERT INTO module_documents (module_id, source_key, title, body_text)
  VALUES (draft_id, 'test', 'Draft', 'Test source') RETURNING id INTO document_test;
  INSERT INTO module_chunks (document_id, chunk_index, content, embedding, embedding_model)
  VALUES (document_test, 0, 'Test source', q, 'sentence-transformers/all-MiniLM-L6-v2');

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'semantic-old-' || gen_random_uuid()::text, 'TESTOLD', 'Old', TRUE)
  RETURNING id INTO old_id;
  INSERT INTO module_documents (module_id, source_key, title, body_text, is_current)
  VALUES (old_id, 'test', 'Old', 'Test source', FALSE) RETURNING id INTO document_test;
  INSERT INTO module_chunks (document_id, chunk_index, content, embedding, embedding_model)
  VALUES (document_test, 0, 'Test source', q, 'sentence-transformers/all-MiniLM-L6-v2');

  IF EXISTS (SELECT 1 FROM search_module_semantic(q, 50) WHERE module_id IN (draft_id, old_id))
    THEN RAISE EXCEPTION 'Draft or retired source returned'; END IF;
  RAISE NOTICE 'ST-001-06: semantic self-match, dimensions, limits and source scope checks passed';
END;
$test$;
ROLLBACK;
