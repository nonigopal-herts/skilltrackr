-- Session-local inspection helper. No application data is written by this file.
-- Digests include entire records but emit only hashes and counts, never user data.
CREATE TEMP TABLE cleanup_session_guard (unused boolean);
CREATE OR REPLACE FUNCTION pg_temp.course_cleanup_state()
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  preserved jsonb := '{}'::jsonb;
  t record;
  d jsonb;
  legacy_courses bigint;
  legacy_vectors bigint;
  legacy_actions bigint;
  verified_courses bigint;
  verified_vectors bigint;
  active_courses bigint;
  active_verified bigint;
  active_legacy bigint;
  other_courses bigint;
  legacy_digest text;
  legacy_vector_digest text;
  legacy_action_digest text;
BEGIN
  -- Snapshot every ordinary public table except the three explicitly managed below.
  -- This covers profiles, CV metadata, skills, LMS staging, review and RAG tables
  -- without relying on a hard-coded list of the educational schema.
  FOR t IN
    SELECT n.nspname AS schema_name, c.relname AS table_name
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p')
      AND c.relname NOT IN ('courses','course_embeddings','user_course_actions')
    ORDER BY c.relname
  LOOP
    EXECUTE format(
      'SELECT jsonb_build_object(''count'',count(*),''digest'',md5(COALESCE(string_agg(h,'','' ORDER BY h),''''))) FROM (SELECT md5(to_jsonb(x)::text) AS h FROM %I.%I x) q',
      t.schema_name, t.table_name
    ) INTO d;
    preserved := preserved || jsonb_build_object(t.table_name,d);
  END LOOP;

  SELECT count(*) FILTER (WHERE catalogue_origin='legacy'),
         count(*) FILTER (WHERE catalogue_origin='verified'),
         count(*) FILTER (WHERE catalogue_active),
         count(*) FILTER (WHERE catalogue_active AND catalogue_origin='verified'),
         count(*) FILTER (WHERE catalogue_active AND catalogue_origin='legacy'),
         count(*) FILTER (WHERE catalogue_origin NOT IN ('legacy','verified'))
  INTO legacy_courses, verified_courses, active_courses, active_verified, active_legacy, other_courses
  FROM courses;

  SELECT count(*) FILTER (WHERE c.catalogue_origin='legacy'),
         count(*) FILTER (WHERE c.catalogue_origin='verified')
  INTO legacy_vectors, verified_vectors
  FROM course_embeddings e JOIN courses c ON c.id=e.course_id;

  SELECT count(*) INTO legacy_actions
  FROM user_course_actions a JOIN courses c ON c.id=a.course_id
  WHERE c.catalogue_origin='legacy';

  -- The only rows eligible for deletion are the legacy course rows and their
  -- dependent vectors/actions. Fingerprint both sets before the backup.
  SELECT md5(COALESCE(string_agg(h,',' ORDER BY h),'')) INTO legacy_digest
  FROM (SELECT md5(to_jsonb(c)::text) AS h FROM courses c WHERE catalogue_origin='legacy') q;
  SELECT md5(COALESCE(string_agg(h,',' ORDER BY h),'')) INTO legacy_vector_digest
  FROM (SELECT md5(to_jsonb(e)::text) AS h FROM course_embeddings e JOIN courses c ON c.id=e.course_id WHERE c.catalogue_origin='legacy') q;
  SELECT md5(COALESCE(string_agg(h,',' ORDER BY h),'')) INTO legacy_action_digest
  FROM (SELECT md5(to_jsonb(a)::text) AS h FROM user_course_actions a JOIN courses c ON c.id=a.course_id WHERE c.catalogue_origin='legacy') q;

  SELECT jsonb_build_object('count',count(*),'digest',md5(COALESCE(string_agg(h,',' ORDER BY h),''))) INTO d
  FROM (SELECT md5(to_jsonb(c)::text) AS h FROM courses c WHERE catalogue_origin<>'legacy') q;
  preserved := preserved || jsonb_build_object('courses',d);

  SELECT jsonb_build_object('count',count(*),'digest',md5(COALESCE(string_agg(h,',' ORDER BY h),''))) INTO d
  FROM (SELECT md5(to_jsonb(e)::text) AS h FROM course_embeddings e LEFT JOIN courses c ON c.id=e.course_id WHERE c.catalogue_origin IS DISTINCT FROM 'legacy') q;
  preserved := preserved || jsonb_build_object('course_embeddings',d);

  SELECT jsonb_build_object('count',count(*),'digest',md5(COALESCE(string_agg(h,',' ORDER BY h),''))) INTO d
  FROM (SELECT md5(to_jsonb(a)::text) AS h FROM user_course_actions a LEFT JOIN courses c ON c.id=a.course_id WHERE c.catalogue_origin IS DISTINCT FROM 'legacy') q;
  preserved := preserved || jsonb_build_object('user_course_actions',d);

  RETURN jsonb_build_object(
    'legacy_courses',legacy_courses,'legacy_vectors',legacy_vectors,'legacy_actions',legacy_actions,
    'legacy_digest',legacy_digest,'legacy_vector_digest',legacy_vector_digest,'legacy_action_digest',legacy_action_digest,
    'verified_courses',verified_courses,'verified_vectors',verified_vectors,'active_courses',active_courses,
    'active_verified',active_verified,'active_legacy',active_legacy,'other_courses',other_courses,
    'preserved',preserved
  );
END;
$$;
