-- ST-002-01: chunk-level RRF for traceable RAG evidence (not answer generation).
SELECT pg_advisory_xact_lock(72810001);

CREATE OR REPLACE FUNCTION search_module_evidence(
  p_query text, p_query_vector vector, p_limit integer DEFAULT 6,
  p_module_id uuid DEFAULT NULL
)
RETURNS TABLE (
  module_id uuid,
  module_code text,
  module_title text,
  source_system text,
  document_id uuid,
  document_revision integer,
  document_title text,
  document_sha256 text,
  source_key text,
  source_url text,
  chunk_id uuid,
  chunk_index integer,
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
  IF p_query IS NULL OR char_length(btrim(p_query)) NOT BETWEEN 1 AND 300
      OR p_query_vector IS NULL OR vector_dims(p_query_vector) <> 384 THEN
    RETURN;
  END IF;
  IF abs(-(p_query_vector <#> p_query_vector) - 1.0) > 0.003 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH eligible AS NOT MATERIALIZED (
    SELECT c.id AS cid, c.chunk_index AS ci, c.content AS content,
      c.search_vector AS lexemes, c.embedding AS embedding, c.embedding_model AS model,
      d.id AS did, d.revision AS rev, d.title AS doc_title, d.content_sha256 AS doc_hash,
      d.source_key AS doc_key, d.source_url AS doc_url,
      m.id AS mid, m.module_code AS code, m.title AS mod_title, m.source_system AS origin
    FROM module_chunks c
    JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published
      AND m.source_system IN ('synthetic','canvas_mock')
      AND (p_module_id IS NULL OR m.id = p_module_id)
  ), query_input AS (
    -- Convert the server-generated AND lexemes to OR to retrieve partial
    -- lexical matches for natural-language questions. No dynamic SQL.
    SELECT replace(plainto_tsquery('english'::regconfig, btrim(p_query))::text,
                   ' & ', ' | ')::tsquery AS q
  ), lexical_scores AS (
    SELECT e.cid, ts_rank_cd(e.lexemes, qi.q, 32)::double precision AS score
    FROM eligible e CROSS JOIN query_input qi
    WHERE numnode(qi.q) > 0 AND e.lexemes @@ qi.q
    ORDER BY score DESC, e.cid LIMIT 50
  ), semantic_scores AS (
    SELECT e.cid,
      LEAST(1.0, GREATEST(-1.0, 1.0 - (e.embedding <=> p_query_vector)))::double precision AS score
    FROM eligible e
    WHERE e.embedding IS NOT NULL AND e.model = 'sentence-transformers/all-MiniLM-L6-v2'
    ORDER BY score DESC, e.cid LIMIT 50
  ), keyword AS (
    SELECT k.cid, k.score, row_number() OVER (ORDER BY k.score DESC, k.cid) AS pos
    FROM lexical_scores k
  ), semantic AS (
    SELECT s.cid, s.score, row_number() OVER (ORDER BY s.score DESC, s.cid) AS pos
    FROM semantic_scores s
  ), fused AS (
    SELECT COALESCE(k.cid, s.cid) AS cid, k.pos AS kr, s.pos AS sr,
      k.score AS ks, s.score AS ss,
      (COALESCE(1.0::double precision / (60 + k.pos), 0.0)
       + COALESCE(1.0::double precision / (60 + s.pos), 0.0)) AS score
    FROM keyword k FULL OUTER JOIN semantic s ON k.cid = s.cid
  )
  SELECT e.mid, e.code, e.mod_title, e.origin, e.did, e.rev, e.doc_title,
    e.doc_hash, e.doc_key, e.doc_url, e.cid, e.ci, e.content,
    f.kr, f.sr, f.ks, f.ss, f.score
  FROM fused f JOIN eligible e ON e.cid = f.cid
  ORDER BY f.score DESC, e.code, e.did, e.ci, e.cid
  LIMIT GREATEST(1, LEAST(12, COALESCE(p_limit, 6)));
END;
$search$;
