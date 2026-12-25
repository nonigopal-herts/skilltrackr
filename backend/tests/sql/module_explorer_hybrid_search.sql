BEGIN;
DO $test$
DECLARE
  q vector;
  keyword_only uuid;
  draft_id uuid;
  retired_id uuid;
  doc uuid;
  candidate record;
BEGIN
  SELECT c.embedding INTO q FROM module_chunks c
    JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE m.module_code = 'ST106' AND d.is_current AND c.embedding IS NOT NULL
    ORDER BY d.source_key, c.chunk_index LIMIT 1;
  IF q IS NULL THEN RAISE EXCEPTION 'Missing ST106 fixture embedding'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM search_module_hybrid('semantic search', q, 1)
    WHERE module_code = 'ST106' AND keyword_rank = 1 AND semantic_rank = 1
      AND abs(hybrid_score - 2.0/61.0) < 0.00000001
      AND chunk_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Expected fused ST106 first'; END IF;
  IF (SELECT count(*) FROM search_module_hybrid('semantic search', q, 3)) <> 3
  THEN RAISE EXCEPTION 'Expected three results'; END IF;
  IF EXISTS (
    SELECT module_id FROM search_module_hybrid('semantic search', q, 50)
    GROUP BY module_id HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'Duplicate modules'; END IF;

  -- Validate every score and evidence tuple against the two search branches.
  FOR candidate IN SELECT * FROM search_module_hybrid('semantic search', q, 50) LOOP
    IF abs(candidate.hybrid_score -
        (COALESCE(1.0/(60 + candidate.keyword_rank), 0.0)
         + COALESCE(1.0/(60 + candidate.semantic_rank), 0.0))) > 0.00000001
    THEN RAISE EXCEPTION 'Incorrect RRF calculation'; END IF;
    IF candidate.chunk_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
      WHERE c.id = candidate.chunk_id AND d.id = candidate.document_id
        AND d.revision = candidate.document_revision AND c.content = candidate.excerpt
        AND d.module_id = candidate.module_id AND d.is_current
    ) THEN RAISE EXCEPTION 'Inconsistent evidence tuple'; END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM search_module_hybrid('', q))
    OR EXISTS (SELECT 1 FROM search_module_hybrid(NULL, q))
    OR EXISTS (SELECT 1 FROM search_module_hybrid(repeat('x', 301), q))
    OR EXISTS (SELECT 1 FROM search_module_hybrid('database', NULL::vector))
    OR EXISTS (SELECT 1 FROM search_module_hybrid('database', '[1,0]'::vector))
    OR EXISTS (SELECT 1 FROM search_module_hybrid('database', array_fill(0::real, ARRAY[384])::vector))
  THEN RAISE EXCEPTION 'Invalid query accepted'; END IF;

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'hybrid-keyword-' || gen_random_uuid()::text, 'TESTKW', 'fusiontestfixture', TRUE)
  RETURNING id INTO keyword_only;
  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'hybrid-draft-' || gen_random_uuid()::text, 'TESTDRAFT', 'fusiontestfixture', FALSE)
  RETURNING id INTO draft_id;
  INSERT INTO module_documents (module_id, source_key, title, body_text)
  VALUES (draft_id, 'test', 'Draft', 'fusiontestfixture') RETURNING id INTO doc;
  INSERT INTO module_chunks (document_id, chunk_index, content, embedding, embedding_model)
  VALUES (doc, 0, 'fusiontestfixture', q, 'sentence-transformers/all-MiniLM-L6-v2');

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'hybrid-retired-' || gen_random_uuid()::text, 'TESTOLD', 'Old', TRUE)
  RETURNING id INTO retired_id;
  INSERT INTO module_documents (module_id, source_key, title, body_text, is_current)
  VALUES (retired_id, 'test', 'Old', 'fusiontestfixture', FALSE) RETURNING id INTO doc;
  INSERT INTO module_chunks (document_id, chunk_index, content, embedding, embedding_model)
  VALUES (doc, 0, 'fusiontestfixture', q, 'sentence-transformers/all-MiniLM-L6-v2');

  IF NOT EXISTS (
    SELECT 1 FROM search_module_hybrid('fusiontestfixture', q, 50)
    WHERE module_id = keyword_only AND keyword_rank = 1 AND semantic_rank IS NULL
      AND semantic_score IS NULL AND chunk_id IS NULL
  ) THEN RAISE EXCEPTION 'Keyword-only candidate missing'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM search_module_hybrid('fusiontestfixture', q, 50)
    WHERE module_code = 'ST106' AND keyword_rank IS NULL AND semantic_rank = 1
      AND keyword_score IS NULL AND chunk_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Semantic-only candidate missing'; END IF;
  IF EXISTS (
    SELECT 1 FROM search_module_hybrid('fusiontestfixture', q, 50)
    WHERE module_id IN (draft_id, retired_id)
  ) THEN RAISE EXCEPTION 'Draft or retired source returned'; END IF;

  RAISE NOTICE 'ST-001-07: RRF, ranking, single-branch matches, evidence and scope checks passed';
END;
$test$;
ROLLBACK;
