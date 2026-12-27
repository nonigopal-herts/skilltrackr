-- Local Canvas mock staging. Imported content is never auto-published.
SELECT pg_advisory_xact_lock(72810001);

CREATE TABLE IF NOT EXISTS canvas_mock_module_meta (
  learning_module_id uuid PRIMARY KEY REFERENCES learning_modules(id) ON DELETE RESTRICT,
  course_id bigint NOT NULL CHECK (course_id > 0),
  canvas_module_id bigint NOT NULL CHECK (canvas_module_id > 0),
  course_name text NOT NULL CHECK (length(btrim(course_name)) BETWEEN 1 AND 300),
  is_present boolean NOT NULL DEFAULT true,
  UNIQUE (course_id, canvas_module_id)
);

CREATE TABLE IF NOT EXISTS canvas_mock_sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  source_stats jsonb NOT NULL CHECK (jsonb_typeof(source_stats) = 'object'),
  modules_created integer NOT NULL CHECK (modules_created >= 0),
  modules_updated integer NOT NULL CHECK (modules_updated >= 0),
  modules_retired integer NOT NULL CHECK (modules_retired >= 0),
  documents_created integer NOT NULL CHECK (documents_created >= 0),
  documents_revised integer NOT NULL CHECK (documents_revised >= 0),
  documents_retired integer NOT NULL CHECK (documents_retired >= 0),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE OR REPLACE FUNCTION apply_canvas_mock_snapshot(payload jsonb)
RETURNS TABLE(run_id uuid, modules_created integer, modules_updated integer, modules_retired integer,
              documents_created integer, documents_revised integer, documents_retired integer)
LANGUAGE plpgsql AS $$
DECLARE
  incoming jsonb;
  doc jsonb;
  lm_id uuid;
  cid bigint;
  mid bigint;
  wanted_code text;
  external_id text;
  description_text text;
  previous_doc module_documents%ROWTYPE;
  previous_revision integer;
  affected integer;
  changed boolean;
  created_module boolean;
  m_created integer := 0;
  m_updated integer := 0;
  m_retired integer := 0;
  d_created integer := 0;
  d_revised integer := 0;
  d_retired integer := 0;
  recorded uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(72810007);
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object'
    OR payload->>'schema_version' IS DISTINCT FROM '1.0.0'
    OR payload->>'source_system' IS DISTINCT FROM 'canvas_mock'
    OR COALESCE(payload->>'content_sha256','') !~ '^[a-f0-9]{64}$'
    OR jsonb_typeof(payload->'modules') IS DISTINCT FROM 'array'
    OR jsonb_typeof(payload->'stats') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'Invalid Canvas mock snapshot'; END IF;
  IF jsonb_array_length(payload->'modules') NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Empty or oversized Canvas mock snapshot refused';
  END IF;
  IF EXISTS (SELECT 1 FROM learning_modules WHERE source_system='canvas_mock' AND is_published)
  THEN RAISE EXCEPTION 'Canvas mock staging refused: published mock modules exist'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(payload->'modules') x
      GROUP BY x->>'source_external_id' HAVING count(*)>1)
    OR EXISTS (SELECT 1 FROM jsonb_array_elements(payload->'modules') x
      GROUP BY x->>'module_code' HAVING count(*)>1)
  THEN RAISE EXCEPTION 'Duplicate mock module identity'; END IF;

  FOR incoming IN SELECT value FROM jsonb_array_elements(payload->'modules') LOOP
    IF jsonb_typeof(incoming) IS DISTINCT FROM 'object'
      OR COALESCE(incoming->>'course_id','') !~ '^[1-9][0-9]{0,11}$'
      OR COALESCE(incoming->>'canvas_module_id','') !~ '^[1-9][0-9]{0,11}$'
      OR COALESCE(length(btrim(incoming->>'title')),0) NOT BETWEEN 1 AND 300
      OR COALESCE(length(btrim(incoming->>'course_name')),0) NOT BETWEEN 1 AND 300
      OR jsonb_typeof(incoming->'documents') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'Invalid mock module'; END IF;
    cid := (incoming->>'course_id')::bigint;
    mid := (incoming->>'canvas_module_id')::bigint;
    external_id := 'course:' || cid || ':module:' || mid;
    wanted_code := 'CM-' || mid;
    IF incoming->>'source_external_id' IS DISTINCT FROM external_id
      OR incoming->>'module_code' IS DISTINCT FROM wanted_code
      OR jsonb_array_length(incoming->'documents') > 20
    THEN RAISE EXCEPTION 'Mock module identity or document limit mismatch'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(incoming->'documents') x
      GROUP BY x->>'source_key' HAVING count(*)>1)
    THEN RAISE EXCEPTION 'Duplicate mock page identity'; END IF;
    description_text := 'Canvas mock course: ' || (incoming->>'course_name');
    SELECT id INTO lm_id FROM learning_modules
      WHERE source_system='canvas_mock' AND source_external_id=external_id FOR UPDATE;
    created_module := NOT FOUND;
    changed := false;
    IF created_module THEN
      INSERT INTO learning_modules(source_system,source_external_id,module_code,title,description,is_published)
      VALUES('canvas_mock',external_id,wanted_code,incoming->>'title',description_text,false)
      RETURNING id INTO lm_id;
      m_created := m_created + 1;
    ELSE
      UPDATE learning_modules SET module_code=wanted_code,title=incoming->>'title',
        description=description_text,updated_at=clock_timestamp()
      WHERE id=lm_id AND (module_code,title,description) IS DISTINCT FROM
        (wanted_code,incoming->>'title',description_text);
      changed := FOUND;
    END IF;
    INSERT INTO canvas_mock_module_meta(learning_module_id,course_id,canvas_module_id,course_name,is_present)
      VALUES(lm_id,cid,mid,incoming->>'course_name',true)
      ON CONFLICT (learning_module_id) DO UPDATE SET course_name=EXCLUDED.course_name,is_present=true
      WHERE (canvas_mock_module_meta.course_name,canvas_mock_module_meta.is_present)
        IS DISTINCT FROM (EXCLUDED.course_name,true);
    changed := changed OR FOUND;
    IF changed AND NOT created_module THEN m_updated := m_updated + 1; END IF;

    FOR doc IN SELECT value FROM jsonb_array_elements(incoming->'documents') LOOP
      IF jsonb_typeof(doc) IS DISTINCT FROM 'object'
        OR COALESCE(doc->>'source_key','') !~ '^page:[1-9][0-9]{0,11}$'
        OR COALESCE(length(btrim(doc->>'title')),0) NOT BETWEEN 1 AND 300
        OR COALESCE(length(btrim(doc->>'body_text')),0) NOT BETWEEN 1 AND 20000
        OR COALESCE(doc->>'content_sha256','') !~ '^[a-f0-9]{64}$'
        OR encode(digest(doc->>'body_text','sha256'),'hex') IS DISTINCT FROM doc->>'content_sha256'
        OR COALESCE(doc->>'source_path','') !~ ('^/api/v1/courses/' || cid || '/pages/[a-z0-9-]+$')
      THEN RAISE EXCEPTION 'Invalid mock page or content hash'; END IF;
      SELECT * INTO previous_doc FROM module_documents
        WHERE module_id=lm_id AND source_key=doc->>'source_key' AND is_current FOR UPDATE;
      IF FOUND THEN
        IF (previous_doc.title,previous_doc.body_text,previous_doc.source_url) IS NOT DISTINCT FROM
          (doc->>'title',doc->>'body_text',doc->>'source_path') THEN CONTINUE; END IF;
        UPDATE module_documents SET is_current=false WHERE id=previous_doc.id;
      END IF;
      SELECT COALESCE(max(revision),0) INTO previous_revision FROM module_documents
        WHERE module_id=lm_id AND source_key=doc->>'source_key';
      INSERT INTO module_documents(module_id,source_key,revision,title,body_text,source_url,is_current)
        VALUES(lm_id,doc->>'source_key',previous_revision+1,doc->>'title',doc->>'body_text',doc->>'source_path',true);
      IF previous_revision=0 THEN d_created:=d_created+1; ELSE d_revised:=d_revised+1; END IF;
    END LOOP;
    UPDATE module_documents d SET is_current=false WHERE d.module_id=lm_id AND d.is_current
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(incoming->'documents') x WHERE x->>'source_key'=d.source_key);
    GET DIAGNOSTICS affected = ROW_COUNT;
    d_retired := d_retired + affected;
  END LOOP;

  -- Missing modules and pages are retired, never deleted. This is a full
  -- snapshot reconciliation only, not an incremental API delta.
  UPDATE canvas_mock_module_meta meta SET is_present=false
    FROM learning_modules lm WHERE lm.id=meta.learning_module_id AND lm.source_system='canvas_mock'
      AND meta.is_present AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(payload->'modules') x WHERE x->>'source_external_id'=lm.source_external_id
      );
  GET DIAGNOSTICS m_retired = ROW_COUNT;
  UPDATE module_documents d SET is_current=false FROM canvas_mock_module_meta meta
    JOIN learning_modules lm ON lm.id=meta.learning_module_id
    WHERE d.module_id=meta.learning_module_id AND lm.source_system='canvas_mock' AND NOT meta.is_present AND d.is_current;
  GET DIAGNOSTICS affected = ROW_COUNT;
  d_retired := d_retired + affected;

  INSERT INTO canvas_mock_sync_runs(content_sha256,source_stats,modules_created,modules_updated,modules_retired,
    documents_created,documents_revised,documents_retired)
    VALUES(payload->>'content_sha256',payload->'stats',m_created,m_updated,m_retired,d_created,d_revised,d_retired)
    RETURNING id INTO recorded;
  RETURN QUERY SELECT recorded,m_created,m_updated,m_retired,d_created,d_revised,d_retired;
END;
$$;

CREATE OR REPLACE VIEW canvas_mock_stage AS
SELECT lm.id AS module_id,lm.source_external_id,lm.module_code,lm.title,lm.is_published,
  meta.course_id,meta.canvas_module_id,meta.course_name,meta.is_present,
  (SELECT count(*)::integer FROM module_documents d WHERE d.module_id=lm.id AND d.is_current) AS current_document_count,
  (SELECT count(*)::integer FROM module_documents d WHERE d.module_id=lm.id) AS revision_count
FROM canvas_mock_module_meta meta JOIN learning_modules lm ON lm.id=meta.learning_module_id
WHERE lm.source_system='canvas_mock';
