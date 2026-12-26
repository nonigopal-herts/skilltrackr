-- Additive, local synthetic evaluation review workflow. Run in a transaction.
SELECT pg_advisory_xact_lock(72810001);

-- Each frozen evidence snapshot has distinct citation IDs. A quote being a
-- substring is an integrity check, not proof of semantic support.
CREATE OR REPLACE FUNCTION review_valid_citations(citations jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  cite jsonb;
  seen text[] := ARRAY[]::text[];
  key text;
BEGIN
  IF jsonb_typeof(citations) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
  IF jsonb_array_length(citations) NOT BETWEEN 1 AND 4 THEN RETURN false; END IF;
  FOR cite IN SELECT value FROM jsonb_array_elements(citations) LOOP
    IF jsonb_typeof(cite) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    FOREACH key IN ARRAY ARRAY['id','module_code','document_id','document_title','source_key',
      'document_sha256','chunk_id','source_system','excerpt'] LOOP
      IF jsonb_typeof(cite->key) IS DISTINCT FROM 'string'
        OR length(btrim(cite->>key)) NOT BETWEEN 1 AND 4000 THEN RETURN false; END IF;
    END LOOP;
    IF cite->>'id' !~ '^E[1-4]$' OR cite->>'id' = ANY(seen)
      OR cite->>'source_system' <> 'synthetic'
      OR cite->>'document_sha256' !~ '^[a-f0-9]{64}$'
      OR cite->>'document_id' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      OR cite->>'chunk_id' !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      OR jsonb_typeof(cite->'document_revision') IS DISTINCT FROM 'number'
      OR cite->>'document_revision' !~ '^[1-9][0-9]{0,8}$'
      OR jsonb_typeof(cite->'chunk_index') IS DISTINCT FROM 'number'
      OR cite->>'chunk_index' !~ '^(0|[1-9][0-9]{0,8})$' THEN RETURN false; END IF;
    seen := array_append(seen, cite->>'id');
  END LOOP;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION review_valid_claims(claims jsonb, citations jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  claim jsonb;
  evidence text;
BEGIN
  IF NOT review_valid_citations(citations) OR jsonb_typeof(claims) IS DISTINCT FROM 'array'
    THEN RETURN false; END IF;
  IF jsonb_array_length(claims) NOT BETWEEN 1 AND 3 THEN RETURN false; END IF;
  FOR claim IN SELECT value FROM jsonb_array_elements(claims) LOOP
    IF jsonb_typeof(claim) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF claim - ARRAY['text','citation_id','quote'] <> '{}'::jsonb
      OR jsonb_typeof(claim->'text') IS DISTINCT FROM 'string'
      OR length(btrim(claim->>'text')) NOT BETWEEN 1 AND 800
      OR jsonb_typeof(claim->'citation_id') IS DISTINCT FROM 'string'
      OR jsonb_typeof(claim->'quote') IS DISTINCT FROM 'string'
      OR length(btrim(claim->>'quote')) NOT BETWEEN 1 AND 1000 THEN RETURN false; END IF;
    SELECT value->>'excerpt' INTO evidence FROM jsonb_array_elements(citations)
      WHERE value->>'id' = claim->>'citation_id';
    IF evidence IS NULL OR strpos(evidence, claim->>'quote') = 0 THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END;
$$;

-- Review rights are explicitly granted by a local administrator, never by
-- registration or by a client-supplied reviewer role. Inactive assignments
-- retain attribution for historical decisions.
CREATE TABLE IF NOT EXISTS rag_reviewers (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  granted_at timestamptz NOT NULL DEFAULT now()
);

-- Store original frozen benchmark answers, not arbitrary student questions.
-- Source references are snapshots: no cascading link to mutable live documents.
CREATE TABLE IF NOT EXISTS rag_review_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_run_id uuid NOT NULL,
  source_case_id text NOT NULL CHECK (source_case_id ~ '^RAG-[0-9]{3}$'),
  source_report_sha256 text NOT NULL CHECK (source_report_sha256 ~ '^[a-f0-9]{64}$'),
  dataset_sha256 text NOT NULL CHECK (dataset_sha256 ~ '^[a-f0-9]{64}$'),
  question text NOT NULL CHECK (length(btrim(question)) BETWEEN 1 AND 300),
  reference_answer text NOT NULL CHECK (length(btrim(reference_answer)) BETWEEN 1 AND 2000),
  rubric text[] NOT NULL CHECK (cardinality(rubric) BETWEEN 1 AND 16
    AND array_position(rubric, NULL) IS NULL),
  original_claims jsonb NOT NULL,
  original_citations jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_run_id, source_case_id),
  UNIQUE (source_report_sha256, source_case_id),
  CONSTRAINT rag_review_original_evidence CHECK (review_valid_claims(original_claims, original_citations))
);

-- A case can receive exactly one terminal decision. A correction is a
-- separate set of claims, never an overwrite of the AI-generated answer.
CREATE TABLE IF NOT EXISTS rag_review_decisions (
  item_id uuid PRIMARY KEY REFERENCES rag_review_items(id) ON DELETE RESTRICT,
  reviewer_id uuid NOT NULL REFERENCES rag_reviewers(user_id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('approved','edited','rejected')),
  rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 1 AND 2000),
  edited_claims jsonb,
  decided_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rag_review_edit_shape CHECK (
    (decision = 'edited' AND edited_claims IS NOT NULL AND jsonb_typeof(edited_claims) = 'array')
    OR (decision IN ('approved','rejected') AND edited_claims IS NULL)
  )
);

CREATE OR REPLACE FUNCTION review_validate_decision()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  active boolean;
  original jsonb;
  frozen_citations jsonb;
BEGIN
  -- Lock the assignment against concurrent revoke until this decision commits.
  SELECT is_active INTO active FROM rag_reviewers WHERE user_id = NEW.reviewer_id FOR SHARE;
  IF active IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Active human reviewer assignment required' USING ERRCODE = '23514';
  END IF;
  SELECT original_claims, original_citations INTO original, frozen_citations
    FROM rag_review_items WHERE id = NEW.item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review item does not exist' USING ERRCODE = '23503';
  END IF;
  IF NEW.decision = 'edited' AND (
    NOT review_valid_claims(NEW.edited_claims, frozen_citations)
    OR NEW.edited_claims = original
  ) THEN
    RAISE EXCEPTION 'Edits require changed claims with valid frozen evidence'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION review_immutable_row()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Frozen review records cannot be changed or deleted'
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS rag_review_item_immutable ON rag_review_items;
CREATE TRIGGER rag_review_item_immutable BEFORE UPDATE OR DELETE ON rag_review_items
  FOR EACH ROW EXECUTE FUNCTION review_immutable_row();
DROP TRIGGER IF EXISTS rag_review_decision_validate ON rag_review_decisions;
CREATE TRIGGER rag_review_decision_validate BEFORE INSERT ON rag_review_decisions
  FOR EACH ROW EXECUTE FUNCTION review_validate_decision();
DROP TRIGGER IF EXISTS rag_review_decision_immutable ON rag_review_decisions;
CREATE TRIGGER rag_review_decision_immutable BEFORE UPDATE OR DELETE ON rag_review_decisions
  FOR EACH ROW EXECUTE FUNCTION review_immutable_row();

-- No decision means pending. Pending/rejected answers do not expose reviewed
-- claims; the original response remains available for authorised inspection.
CREATE OR REPLACE VIEW rag_review_queue AS
SELECT i.id, i.source_run_id, i.source_case_id, i.source_report_sha256,
       i.dataset_sha256, i.question, i.reference_answer, i.rubric,
       i.original_claims, i.original_citations, i.created_at,
       COALESCE(d.decision, 'pending') AS status,
       d.reviewer_id, d.rationale, d.decided_at,
       CASE d.decision WHEN 'approved' THEN i.original_claims
         WHEN 'edited' THEN d.edited_claims ELSE NULL::jsonb END AS reviewed_claims
FROM rag_review_items i LEFT JOIN rag_review_decisions d ON d.item_id = i.id;
