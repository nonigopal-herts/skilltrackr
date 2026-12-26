BEGIN;
DO $test$
DECLARE
  reviewer uuid;
  ordinary_user uuid;
  run_id uuid := gen_random_uuid();
  item_a uuid;
  item_b uuid;
  item_c uuid;
  original jsonb := '[{"text":"Inspect evidence.","citation_id":"E1","quote":"Inspect evidence."}]';
  edited jsonb := '[{"text":"Compare sources before accepting an answer.","citation_id":"E1","quote":"Compare sources before accepting an answer."}]';
  forged jsonb := '[{"text":"Invented.","citation_id":"E1","quote":"Not in the source."}]';
  citations jsonb := jsonb_build_array(jsonb_build_object(
    'id','E1','module_code','ST106','document_id',gen_random_uuid()::text,
    'document_title','Synthetic guide','source_key','learning-guide',
    'document_sha256',repeat('a',64),'chunk_id',gen_random_uuid()::text,
    'source_system','synthetic','excerpt','Inspect evidence. Compare sources before accepting an answer.',
    'document_revision',1,'chunk_index',0));
  report_hash text := encode(digest(run_id::text,'sha256'),'hex');
  dataset_hash text := repeat('b',64);
BEGIN
  IF NOT review_valid_claims(original,citations) OR review_valid_claims(forged,citations)
    OR review_valid_claims(original,citations || citations)
    OR review_valid_claims(original,jsonb_set(citations,'{0,source_system}','"canvas_mock"'))
    OR review_valid_claims('null'::jsonb,citations)
    OR review_valid_claims(original,'{}'::jsonb)
    OR review_valid_claims(jsonb_set(original,'{0,citation_id}','"E4"'),citations)
  THEN RAISE EXCEPTION 'Evidence validation failed'; END IF;

  INSERT INTO users(email,password_hash)
    VALUES ('review-fixture-'||gen_random_uuid()||'@example.invalid','not-a-login')
    RETURNING id INTO reviewer;
  INSERT INTO users(email,password_hash)
    VALUES ('ordinary-fixture-'||gen_random_uuid()||'@example.invalid','not-a-login')
    RETURNING id INTO ordinary_user;
  INSERT INTO rag_reviewers(user_id) VALUES (reviewer);
  INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,
    question,reference_answer,rubric,original_claims,original_citations)
    VALUES(run_id,'RAG-901',report_hash,dataset_hash,'How to review?','Compare sources.',
    ARRAY['Inspect evidence'],original,citations) RETURNING id INTO item_a;
  INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,
    question,reference_answer,rubric,original_claims,original_citations)
    VALUES(run_id,'RAG-902',report_hash,dataset_hash,'How to review?','Compare sources.',
    ARRAY['Inspect evidence'],original,citations) RETURNING id INTO item_b;
  INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,
    question,reference_answer,rubric,original_claims,original_citations)
    VALUES(run_id,'RAG-903',report_hash,dataset_hash,'How to review?','Compare sources.',
    ARRAY['Inspect evidence'],original,citations) RETURNING id INTO item_c;

  IF (SELECT count(*) FROM rag_review_queue WHERE id IN (item_a,item_b,item_c)
      AND status='pending' AND reviewed_claims IS NULL AND reviewer_id IS NULL) <> 3
  THEN RAISE EXCEPTION 'Pending state leaked reviewed answer'; END IF;
  BEGIN
    INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,
      question,reference_answer,rubric,original_claims,original_citations)
      VALUES(run_id,'RAG-904',report_hash,dataset_hash,'Review?','Compare.',
      ARRAY['Inspect'],forged,citations);
    RAISE EXCEPTION 'Forged original quote accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
      VALUES(item_a,ordinary_user,'approved','Not assigned');
    RAISE EXCEPTION 'Unassigned reviewer accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE rag_reviewers SET is_active=false WHERE user_id=reviewer;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
      VALUES(item_a,reviewer,'approved','Inactive reviewer');
    RAISE EXCEPTION 'Inactive reviewer accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  UPDATE rag_reviewers SET is_active=true WHERE user_id=reviewer;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
      VALUES(item_a,reviewer,'approved','   ');
    RAISE EXCEPTION 'Empty rationale accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale,edited_claims)
      VALUES(item_b,reviewer,'edited','Forged evidence',forged);
    RAISE EXCEPTION 'Forged edited quote accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale,edited_claims)
      VALUES(item_b,reviewer,'edited','No actual change',original);
    RAISE EXCEPTION 'Unchanged edit accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale,edited_claims)
      VALUES(item_c,reviewer,'rejected','Reject must not release answer',edited);
    RAISE EXCEPTION 'Rejected case unexpectedly accepted edited claims';
  EXCEPTION WHEN check_violation THEN NULL; END;

  INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
    VALUES(item_a,reviewer,'approved','Checked original against source');
  INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale,edited_claims)
    VALUES(item_b,reviewer,'edited','Clarified the answer using the same evidence',edited);
  INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
    VALUES(item_c,reviewer,'rejected','The answer is incomplete');
  IF NOT EXISTS (SELECT 1 FROM rag_review_queue WHERE id=item_a AND status='approved'
      AND reviewed_claims=original AND reviewer_id=reviewer AND decided_at IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM rag_review_queue WHERE id=item_b AND status='edited'
      AND original_claims=original AND reviewed_claims=edited)
    OR NOT EXISTS (SELECT 1 FROM rag_review_queue WHERE id=item_c AND status='rejected'
      AND reviewed_claims IS NULL AND original_claims=original)
  THEN RAISE EXCEPTION 'Terminal review state or original preservation failed'; END IF;
  BEGIN
    INSERT INTO rag_review_decisions(item_id,reviewer_id,decision,rationale)
      VALUES(item_a,reviewer,'rejected','Attempt to overwrite decision');
    RAISE EXCEPTION 'Duplicate terminal decision accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE rag_review_items SET original_claims=edited WHERE id=item_a;
    RAISE EXCEPTION 'Original modified';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
  BEGIN
    UPDATE rag_review_decisions SET rationale='Overwritten' WHERE item_id=item_b;
    RAISE EXCEPTION 'Decision modified';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
  BEGIN
    DELETE FROM rag_review_decisions WHERE item_id=item_c;
    RAISE EXCEPTION 'Decision deleted';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
  BEGIN
    DELETE FROM rag_review_items WHERE id=item_c;
    RAISE EXCEPTION 'Original deleted';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;

  RAISE NOTICE 'ST-004-01: pending/approve/edit/reject, reviewer assignment, evidence and immutable decisions passed';
END;
$test$;
ROLLBACK;
