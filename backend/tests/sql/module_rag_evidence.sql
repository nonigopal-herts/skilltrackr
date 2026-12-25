BEGIN;
DO $test$
DECLARE
  q vector;
  target_module uuid;
  target_chunk uuid;
  target_count integer;
  lexical_module uuid;
  draft_module uuid;
  retired_module uuid;
  doc uuid;
BEGIN
  SELECT c.embedding, m.id, c.id INTO q, target_module, target_chunk
  FROM module_chunks c JOIN module_documents d ON c.document_id = d.id
  JOIN learning_modules m ON m.id = d.module_id
  WHERE m.module_code = 'ST106' AND m.source_system = 'synthetic'
    AND d.is_current AND c.embedding IS NOT NULL
  ORDER BY d.source_key, c.chunk_index LIMIT 1;
  IF q IS NULL THEN RAISE EXCEPTION 'Missing ST106 embedding'; END IF;

  SELECT count(*) INTO target_count FROM module_chunks c
    JOIN module_documents d ON d.id = c.document_id
    WHERE d.module_id = target_module AND d.is_current;
  IF target_count < 2 OR target_count > 12 THEN RAISE EXCEPTION 'Unexpected fixture chunk count'; END IF;

  IF (SELECT count(*) FROM search_module_evidence('semantic search', q, 12, target_module)) <> target_count
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search', q, 12, target_module)
               WHERE module_id <> target_module)
  THEN RAISE EXCEPTION 'Module scope or multichunk retrieval failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM search_module_evidence('semantic search', q, 12, target_module)
                 WHERE chunk_id = target_chunk AND semantic_rank = 1 AND semantic_score > 0.999)
  THEN RAISE EXCEPTION 'Semantic self-match failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM search_module_evidence('semantic zzznonexistentfixture', q, 12, target_module)
                 WHERE keyword_rank IS NOT NULL)
  THEN RAISE EXCEPTION 'Expected partial lexical match'; END IF;
  IF NOT EXISTS (SELECT 1 FROM search_module_evidence('zzznonexistentfixture', q, 12, target_module)
                 WHERE keyword_rank IS NULL AND semantic_rank = 1)
  THEN RAISE EXCEPTION 'Expected semantic-only match'; END IF;

  IF (SELECT count(*) FROM search_module_evidence('semantic search', q, 1)) <> 1
    OR (SELECT count(*) FROM search_module_evidence('semantic search', q, 999)) <> 12
    OR EXISTS (SELECT chunk_id FROM search_module_evidence('semantic search', q, 12)
               GROUP BY chunk_id HAVING count(*) > 1)
  THEN RAISE EXCEPTION 'Limits or uniqueness failed'; END IF;

  -- Verify all returned chunks against their real current source identities.
  IF EXISTS (
    SELECT 1 FROM search_module_evidence('semantic search', q, 12) e
    LEFT JOIN module_chunks c ON c.id = e.chunk_id
    LEFT JOIN module_documents d ON d.id = c.document_id
    LEFT JOIN learning_modules m ON m.id = d.module_id
    WHERE c.id IS NULL OR d.id IS NULL OR m.id IS NULL
      OR NOT d.is_current OR NOT m.is_published
      OR d.id IS DISTINCT FROM e.document_id OR d.revision IS DISTINCT FROM e.document_revision
      OR d.title IS DISTINCT FROM e.document_title OR d.content_sha256 IS DISTINCT FROM e.document_sha256
      OR d.source_key IS DISTINCT FROM e.source_key OR d.source_url IS DISTINCT FROM e.source_url
      OR m.id IS DISTINCT FROM e.module_id OR m.title IS DISTINCT FROM e.module_title
      OR m.module_code IS DISTINCT FROM e.module_code OR m.source_system IS DISTINCT FROM e.source_system
      OR c.chunk_index IS DISTINCT FROM e.chunk_index OR c.content IS DISTINCT FROM e.excerpt
      OR abs(e.hybrid_score - (COALESCE(1.0/(60 + e.keyword_rank),0)
                              + COALESCE(1.0/(60 + e.semantic_rank),0))) > 0.00000001
  ) THEN RAISE EXCEPTION 'Evidence identity or RRF formula failed'; END IF;

  IF EXISTS (SELECT 1 FROM search_module_evidence('', q))
    OR EXISTS (SELECT 1 FROM search_module_evidence(repeat('x',301), q))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search', NULL::vector))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search', '[1,0]'::vector))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search', array_fill(0::real, ARRAY[384])::vector))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search', q, 6, gen_random_uuid()))
  THEN RAISE EXCEPTION 'Invalid input or unknown scope returned evidence'; END IF;

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic','rag-lexical-' || gen_random_uuid()::text,'TESTRAGLEX','Test lexical',TRUE)
  RETURNING id INTO lexical_module;
  INSERT INTO module_documents (module_id,source_key,title,body_text)
  VALUES (lexical_module,'test','Test','raglexicalfixture') RETURNING id INTO doc;
  INSERT INTO module_chunks (document_id,chunk_index,content) VALUES (doc,0,'raglexicalfixture');
  IF NOT EXISTS (SELECT 1 FROM search_module_evidence('raglexicalfixture',q,12,lexical_module)
                 WHERE keyword_rank = 1 AND semantic_rank IS NULL AND semantic_score IS NULL)
  THEN RAISE EXCEPTION 'Lexical-only retrieval failed'; END IF;

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic','rag-draft-' || gen_random_uuid()::text,'TESTRAGDRAFT','Draft',FALSE)
  RETURNING id INTO draft_module;
  INSERT INTO module_documents (module_id,source_key,title,body_text)
  VALUES (draft_module,'test','Draft','semantic search') RETURNING id INTO doc;
  INSERT INTO module_chunks (document_id,chunk_index,content,embedding,embedding_model)
  VALUES (doc,0,'semantic search',q,'sentence-transformers/all-MiniLM-L6-v2');

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic','rag-retired-' || gen_random_uuid()::text,'TESTRAGOLD','Retired',TRUE)
  RETURNING id INTO retired_module;
  INSERT INTO module_documents (module_id,source_key,title,body_text,is_current)
  VALUES (retired_module,'test','Retired','semantic search',FALSE) RETURNING id INTO doc;
  INSERT INTO module_chunks (document_id,chunk_index,content,embedding,embedding_model)
  VALUES (doc,0,'semantic search',q,'sentence-transformers/all-MiniLM-L6-v2');
  IF EXISTS (SELECT 1 FROM search_module_evidence('semantic search',q,12,draft_module))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search',q,12,retired_module))
    OR EXISTS (SELECT 1 FROM search_module_evidence('semantic search',q,12)
               WHERE module_id IN (draft_module,retired_module))
  THEN RAISE EXCEPTION 'Draft or retired evidence returned'; END IF;
  RAISE NOTICE 'ST-002-01: chunk retrieval, module scope, citations, RRF, limits and source access checks passed';
END;
$test$;
ROLLBACK;
