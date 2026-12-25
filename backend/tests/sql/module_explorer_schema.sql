-- Run locally using psql -v ON_ERROR_STOP=1. All test rows roll back.
BEGIN;
DO $test$
DECLARE
  m UUID;
  d UUID;
  c UUID;
  ext TEXT := 'schema-test-' || gen_random_uuid()::TEXT;
BEGIN
  INSERT INTO learning_modules
    (source_system, source_external_id, module_code, title, description, is_published)
  VALUES ('synthetic', ext, 'TEST01', 'Database security', 'Relational data validation', TRUE)
  RETURNING id INTO m;
  INSERT INTO module_documents (module_id, source_key, title, body_text)
  VALUES (m, 'overview', 'Overview', 'SQL database security') RETURNING id INTO d;
  INSERT INTO module_chunks (document_id, chunk_index, content)
  VALUES (d, 0, 'Learn SQL database security') RETURNING id INTO c;
  IF NOT EXISTS (SELECT 1 FROM learning_modules WHERE id = m
      AND search_vector @@ plainto_tsquery('english', 'database security'))
    THEN RAISE EXCEPTION 'Module full-text search failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM module_chunks WHERE id = c
      AND search_vector @@ plainto_tsquery('english', 'database security'))
    THEN RAISE EXCEPTION 'Chunk full-text search failed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM module_documents WHERE id = d AND length(content_sha256) = 64)
    THEN RAISE EXCEPTION 'Source hash failed'; END IF;
  BEGIN
    INSERT INTO learning_modules (source_system, source_external_id, module_code, title)
    VALUES ('synthetic', ext, 'TEST02', 'Duplicate');
    RAISE EXCEPTION 'Duplicate source identity accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO module_documents (module_id, source_key, revision, title, body_text)
    VALUES (m, 'overview', 2, 'Second current version', 'Duplicate current');
    RAISE EXCEPTION 'Two current document revisions accepted';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO module_chunks (document_id, chunk_index, content)
    VALUES (gen_random_uuid(), 0, 'Orphan');
    RAISE EXCEPTION 'Orphan chunk accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  BEGIN
    UPDATE module_chunks SET embedding_model = 'sentence-transformers/all-MiniLM-L6-v2' WHERE id = c;
    RAISE EXCEPTION 'Embedding metadata without vector accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  UPDATE module_chunks SET embedding = array_fill(0.01::real, ARRAY[384])::vector,
    embedding_model = 'sentence-transformers/all-MiniLM-L6-v2' WHERE id = c;
  BEGIN
    UPDATE module_chunks SET embedding = array_fill(0.01::real, ARRAY[383])::vector WHERE id = c;
    RAISE EXCEPTION 'Incorrect vector dimension accepted';
  EXCEPTION WHEN data_exception THEN NULL;
  END;
  IF NOT EXISTS (SELECT 1 FROM module_chunks WHERE id = c AND vector_dims(embedding) = 384)
    THEN RAISE EXCEPTION '384-dimension vector missing'; END IF;
  DELETE FROM learning_modules WHERE id = m;
  IF EXISTS (SELECT 1 FROM module_documents WHERE id = d)
    OR EXISTS (SELECT 1 FROM module_chunks WHERE id = c)
    THEN RAISE EXCEPTION 'Cascade delete failed'; END IF;
  RAISE NOTICE 'ST-001-01: schema regression checks passed';
END;
$test$;
ROLLBACK;
