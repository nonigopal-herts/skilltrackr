-- Validate all current demonstration chunks have compatible embeddings.
BEGIN READ ONLY;
DO $test$
DECLARE
  total integer;
  embedded integer;
BEGIN
  SELECT COUNT(*), COUNT(c.embedding) INTO total, embedded
  FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
  JOIN learning_modules m ON m.id = d.module_id
  WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
    AND m.source_external_id IN (
      SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
    );
  IF total <> 33 OR embedded <> total THEN
    RAISE EXCEPTION 'Expected 33 embedded chunks; found % / %', embedded, total;
  END IF;
  IF EXISTS (
    SELECT 1 FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published AND m.source_system = 'synthetic'
      AND m.source_external_id IN (
        SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n
      )
      AND (c.embedding IS NULL OR vector_dims(c.embedding) <> 384
        OR c.embedding_model IS DISTINCT FROM 'sentence-transformers/all-MiniLM-L6-v2'
        OR c.token_count IS NULL OR c.token_count NOT BETWEEN 1 AND 256
        OR - (c.embedding <#> c.embedding) NOT BETWEEN 0.997 AND 1.003)
  ) THEN RAISE EXCEPTION 'Invalid dimension, model, token count or vector normalisation'; END IF;
  RAISE NOTICE 'ST-001-04: % / % embeddings stored; dimension, tokenizer and norm checks passed',
    embedded, total;
END;
$test$;
ROLLBACK;
