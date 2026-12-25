-- ST-001-06: exact cosine retrieval for the small demonstration corpus.
SELECT pg_advisory_xact_lock(72810001);

CREATE OR REPLACE FUNCTION search_module_semantic(p_query_vector vector, p_limit integer DEFAULT 10)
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
  semantic_score double precision
)
LANGUAGE plpgsql STABLE
AS $search$
BEGIN
  -- Function argument typmods are not enforced; validate explicitly.
  IF p_query_vector IS NULL OR vector_dims(p_query_vector) <> 384 THEN
    RETURN;
  END IF;
  IF abs(-(p_query_vector <#> p_query_vector) - 1.0) > 0.003 THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH scored AS (
    SELECT m.id AS mid, d.id AS did, d.revision, c.id AS cid, c.chunk_index, c.content,
      LEAST(1.0, GREATEST(-1.0, 1.0 - (c.embedding <=> p_query_vector)))::double precision AS score
    FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    WHERE d.is_current AND m.is_published
      AND m.source_system IN ('synthetic','canvas_mock')
      AND c.embedding IS NOT NULL
      AND c.embedding_model = 'sentence-transformers/all-MiniLM-L6-v2'
  ), best AS (
    SELECT DISTINCT ON (s.mid) s.*
    FROM scored s ORDER BY s.mid, s.score DESC, s.did, s.chunk_index, s.cid
  )
  SELECT m.id, m.module_code, m.title, m.description, m.difficulty,
    m.duration_minutes, m.skills, m.source_system, b.did, b.revision,
    b.cid, b.content, b.score
  FROM best b JOIN learning_modules m ON m.id = b.mid
  ORDER BY b.score DESC, m.module_code, m.id
  LIMIT GREATEST(1, LEAST(50, COALESCE(p_limit, 10)));
END;
$search$;
