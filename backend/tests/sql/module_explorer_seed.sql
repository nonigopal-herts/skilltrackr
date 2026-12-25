-- ST-001-02: read-only assertions after loading the unchanged fixture twice.
BEGIN READ ONLY;
DO $test$
DECLARE
  module_total integer;
  doc_total integer;
  current_total integer;
BEGIN
  SELECT COUNT(*) INTO module_total FROM learning_modules
    WHERE source_system = 'synthetic'
      AND source_external_id IN (SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n);
  IF module_total <> 15 THEN RAISE EXCEPTION 'Expected 15 modules; got %', module_total; END IF;

  SELECT COUNT(*), COUNT(*) FILTER (WHERE d.is_current) INTO doc_total, current_total
  FROM module_documents d JOIN learning_modules m ON m.id = d.module_id
  WHERE m.source_system = 'synthetic'
    AND m.source_external_id IN (SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n)
    AND d.source_key IN ('overview', 'learning-guide');
  IF doc_total <> 30 OR current_total <> 30 THEN
    RAISE EXCEPTION 'Expected 30 original/current documents after unchanged repeat; got % / %', doc_total, current_total;
  END IF;

  IF EXISTS (
    SELECT 1 FROM learning_modules m WHERE m.source_system = 'synthetic'
      AND m.source_external_id IN (SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n)
      AND (NOT m.is_published OR cardinality(m.learning_outcomes) = 0 OR cardinality(m.skills) = 0
        OR m.duration_minutes IS NULL OR m.duration_minutes <= 0
        OR (SELECT COUNT(*) FROM module_documents d WHERE d.module_id = m.id
              AND d.is_current AND d.source_key IN ('overview', 'learning-guide')) <> 2)
  ) THEN RAISE EXCEPTION 'Missing module metadata or source documents'; END IF;
  IF EXISTS (
    SELECT 1 FROM module_documents d JOIN learning_modules m ON m.id = d.module_id
    WHERE m.source_system = 'synthetic'
      AND m.source_external_id IN (SELECT 'st-demo-' || lpad(n::text, 3, '0') FROM generate_series(1,15) n)
      AND d.source_key IN ('overview', 'learning-guide')
      AND (d.source_url IS NOT NULL OR length(d.content_sha256) <> 64 OR length(d.body_text) < 100)
  ) THEN RAISE EXCEPTION 'Source provenance/hash/content check failed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM learning_modules WHERE source_system = 'synthetic'
      AND source_external_id = 'st-demo-006'
      AND search_vector @@ plainto_tsquery('english', 'semantic search')
  ) THEN RAISE EXCEPTION 'Expected keyword match missing'; END IF;
  RAISE NOTICE 'ST-001-02: 15 modules / 30 current documents; repeated-seed checks passed';
END;
$test$;
ROLLBACK;
