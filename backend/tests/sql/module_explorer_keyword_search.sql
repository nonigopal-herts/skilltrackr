-- Synthetic corpus and access-scope regression checks; roll back fixture rows.
BEGIN;
DO $test$
DECLARE
  draft_id uuid;
  retired_module_id uuid;
  retired_doc_id uuid;
BEGIN
  IF (SELECT module_code FROM search_module_keywords('relational database design', 1))
      IS DISTINCT FROM 'ST101' THEN
    RAISE EXCEPTION 'Expected ST101 for relational database design'; END IF;
  IF (SELECT module_code FROM search_module_keywords('semantic search', 1))
      IS DISTINCT FROM 'ST106' THEN
    RAISE EXCEPTION 'Expected ST106 for semantic search'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM search_module_keywords('keyboard navigation', 10)
    WHERE module_code = 'ST104' AND chunk_id IS NOT NULL AND document_id IS NOT NULL
      AND excerpt IS NOT NULL
  ) THEN RAISE EXCEPTION 'Expected accessibility chunk evidence'; END IF;
  IF EXISTS (SELECT 1 FROM search_module_keywords('zzfictionalastronomyq', 10))
     OR EXISTS (SELECT 1 FROM search_module_keywords('', 10))
     OR EXISTS (SELECT 1 FROM search_module_keywords(NULL, 10))
     OR EXISTS (SELECT 1 FROM search_module_keywords('the and', 10))
     OR EXISTS (SELECT 1 FROM search_module_keywords(repeat('a', 301), 10))
  THEN RAISE EXCEPTION 'Expected no results for absent/invalid terms'; END IF;
  IF (SELECT COUNT(*) FROM search_module_keywords('learning', 2)) > 2 THEN
    RAISE EXCEPTION 'Result limit ignored'; END IF;
  IF EXISTS (SELECT module_id FROM search_module_keywords('learning', 50)
     GROUP BY module_id HAVING COUNT(*) > 1)
  THEN RAISE EXCEPTION 'Duplicate module results'; END IF;

  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'keyword-draft-' || gen_random_uuid()::text, 'TESTDRAFT',
    'uniquefictionalquartz', false) RETURNING id INTO draft_id;
  INSERT INTO learning_modules (source_system, source_external_id, module_code, title, is_published)
  VALUES ('synthetic', 'keyword-retired-' || gen_random_uuid()::text, 'TESTOLD',
    'Generic fixture', true) RETURNING id INTO retired_module_id;
  INSERT INTO module_documents (module_id, source_key, title, body_text, is_current)
  VALUES (retired_module_id, 'overview', 'Retired source', 'uniquefictionalquartz', false)
  RETURNING id INTO retired_doc_id;
  INSERT INTO module_chunks (document_id, chunk_index, content)
  VALUES (retired_doc_id, 0, 'uniquefictionalquartz');
  IF EXISTS (SELECT 1 FROM search_module_keywords('uniquefictionalquartz', 50)) THEN
    RAISE EXCEPTION 'Draft or retired chunk leaked into keyword results'; END IF;
  -- Lexical parser treats SQL-looking input as data; no dynamic SQL is used.
  PERFORM * FROM search_module_keywords('test''; DROP TABLE learning_modules; --', 10);
  RAISE NOTICE 'ST-001-05: keyword relevance, evidence, limits and source scope checks passed';
END;
$test$;
ROLLBACK;

SELECT module_code, title, round(keyword_score::numeric, 4) AS keyword_score
FROM search_module_keywords('semantic search', 5);
