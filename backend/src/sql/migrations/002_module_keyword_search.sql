-- ST-001-05: keyword retrieval using the existing weighted GIN-indexed tsvectors.
-- Run inside a transaction. No new data or extensions are required.
SELECT pg_advisory_xact_lock(72810001);

CREATE OR REPLACE FUNCTION search_module_keywords(p_query text, p_limit integer DEFAULT 10)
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
  keyword_score double precision
)
LANGUAGE sql STABLE
AS $search$
  WITH query_input AS (
    SELECT plainto_tsquery('english'::regconfig,
      CASE WHEN char_length(btrim(p_query)) BETWEEN 1 AND 300 THEN btrim(p_query) ELSE '' END
    ) AS q
  ),
  module_hits AS (
    SELECT m.id AS mid, ts_rank_cd(m.search_vector, q.q, 32)::double precision AS score
    FROM learning_modules m CROSS JOIN query_input q
    WHERE numnode(q.q) > 0 AND m.is_published
      AND m.source_system IN ('synthetic','canvas_mock')
      AND m.search_vector @@ q.q
  ),
  chunk_hits AS (
    SELECT d.module_id AS mid, d.id AS did, d.revision, c.id AS cid, c.chunk_index,
      c.content, ts_rank_cd(c.search_vector, q.q, 32)::double precision AS score
    FROM module_chunks c JOIN module_documents d ON d.id = c.document_id
    JOIN learning_modules m ON m.id = d.module_id
    CROSS JOIN query_input q
    WHERE numnode(q.q) > 0 AND m.is_published AND d.is_current
      AND m.source_system IN ('synthetic','canvas_mock')
      AND c.search_vector @@ q.q
  ),
  best_chunks AS (
    SELECT DISTINCT ON (ch.mid) ch.*
    FROM chunk_hits ch
    ORDER BY ch.mid, ch.score DESC, ch.did, ch.chunk_index, ch.cid
  ),
  candidate_ids AS (
    SELECT mh.mid FROM module_hits mh
    UNION
    SELECT bc.mid FROM best_chunks bc
  )
  SELECT m.id, m.module_code, m.title, m.description, m.difficulty,
    m.duration_minutes, m.skills, m.source_system,
    bc.did, bc.revision, bc.cid, bc.content,
    (0.65 * COALESCE(mh.score, 0.0) + 0.35 * COALESCE(bc.score, 0.0))::double precision AS rank_score
  FROM candidate_ids candidate
  JOIN learning_modules m ON m.id = candidate.mid
  LEFT JOIN module_hits mh ON mh.mid = m.id
  LEFT JOIN best_chunks bc ON bc.mid = m.id
  ORDER BY rank_score DESC, m.module_code, m.id
  LIMIT GREATEST(1, LEAST(50, COALESCE(p_limit, 10)));
$search$;
