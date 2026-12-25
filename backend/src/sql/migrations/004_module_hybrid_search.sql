-- ST-001-07: equal-weight Reciprocal Rank Fusion (RRF) at module level.
SELECT pg_advisory_xact_lock(72810001);

CREATE OR REPLACE FUNCTION search_module_hybrid(
  p_query text, p_query_vector vector, p_limit integer DEFAULT 10
)
RETURNS TABLE (
  module_id uuid,
  module_code text,
  title text,
  description text,
  difficulty text,
  duration_minutes integer,
  skills text[],
  source_system text,
  document_id uuid,
  document_revision integer,
  chunk_id uuid,
  excerpt text,
  keyword_rank bigint,
  semantic_rank bigint,
  keyword_score double precision,
  semantic_score double precision,
  hybrid_score double precision
)
LANGUAGE plpgsql STABLE
AS $search$
BEGIN
  -- Invalid inputs fail closed, rather than silently changing search mode.
  IF p_query IS NULL OR char_length(btrim(p_query)) NOT BETWEEN 1 AND 300
      OR p_query_vector IS NULL OR vector_dims(p_query_vector) <> 384 THEN
    RETURN;
  END IF;
  IF abs(-(p_query_vector <#> p_query_vector) - 1.0) > 0.003 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH keyword AS (
    SELECT k.*, row_number() OVER (
      ORDER BY k.keyword_score DESC, k.module_code, k.module_id
    ) AS position
    FROM search_module_keywords(p_query, 50) k
  ), semantic AS (
    SELECT s.*, row_number() OVER (
      ORDER BY s.semantic_score DESC, s.module_code, s.module_id
    ) AS position
    FROM search_module_semantic(p_query_vector, 50) s
  ), fused AS (
    SELECT COALESCE(k.module_id, s.module_id) AS mid,
      -- Keep the document, revision, chunk and excerpt from one source.
      CASE WHEN k.chunk_id IS NOT NULL THEN k.document_id ELSE s.document_id END AS did,
      CASE WHEN k.chunk_id IS NOT NULL THEN k.document_revision ELSE s.document_revision END AS revision,
      CASE WHEN k.chunk_id IS NOT NULL THEN k.chunk_id ELSE s.chunk_id END AS cid,
      CASE WHEN k.chunk_id IS NOT NULL THEN k.excerpt ELSE s.excerpt END AS content,
      k.position AS kr, s.position AS sr,
      k.keyword_score AS ks, s.semantic_score AS ss,
      (COALESCE(1.0::double precision / (60 + k.position), 0.0)
       + COALESCE(1.0::double precision / (60 + s.position), 0.0)) AS score
    FROM keyword k FULL OUTER JOIN semantic s ON k.module_id = s.module_id
  )
  SELECT m.id, m.module_code, m.title, m.description, m.difficulty,
    m.duration_minutes, m.skills, m.source_system,
    f.did, f.revision, f.cid, f.content, f.kr, f.sr, f.ks, f.ss, f.score
  FROM fused f JOIN learning_modules m ON m.id = f.mid
  ORDER BY f.score DESC, m.module_code, m.id
  LIMIT GREATEST(1, LEAST(50, COALESCE(p_limit, 10)));
END;
$search$;
