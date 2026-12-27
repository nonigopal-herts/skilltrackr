"""Fetch the local mock snapshot and emit one atomic staging SQL call."""
import argparse
import base64
from copy import deepcopy
from hashlib import sha256
import json
import re
import sys
from threading import Thread

from .canvas_mock_server import make_server
from .canvas_client import CanvasClient, CanvasError, content_digest, require

STATS = {"courses_seen", "courses_skipped", "modules_seen", "modules_skipped", "unpublished_items_skipped",
         "non_page_items_skipped", "unpublished_pages_skipped", "modules_importable",
         "documents_importable", "http_requests"}


def validate_snapshot(snapshot):
    require(isinstance(snapshot, dict) and set(snapshot) == {"schema_version", "source_system", "modules", "content_sha256", "stats"}
            and snapshot["schema_version"] == "1.0.0" and snapshot["source_system"] == "canvas_mock",
            "Invalid mock snapshot identity")
    modules, stats = snapshot["modules"], snapshot["stats"]
    require(isinstance(modules, list) and 1 <= len(modules) <= 50, "Empty/oversized mock snapshot")
    require(isinstance(stats, dict) and set(stats) == STATS
            and all(type(v) is int and 0 <= v <= 10000 for v in stats.values()) and stats["http_requests"] > 0,
            "Invalid mock statistics")
    seen = set()
    codes = set()
    count = 0
    for module in modules:
        require(isinstance(module, dict) and set(module) == {"source_external_id", "course_id", "course_name",
                "canvas_module_id", "module_code", "title", "documents"}, "Invalid mock module shape")
        cid, mid = module["course_id"], module["canvas_module_id"]
        require(all(type(v) is int and 0 < v < 10**12 for v in (cid, mid)), "Invalid source IDs")
        external, code = f"course:{cid}:module:{mid}", f"CM-{mid}"
        require(module["source_external_id"] == external and module["module_code"] == code and
                external not in seen and code not in codes, "Duplicate or inconsistent module identity")
        seen.add(external)
        codes.add(code)
        require(all(isinstance(module[k], str) and 0 < len(module[k].strip()) <= 300 and "\x00" not in module[k]
                    for k in ("course_name", "title")), "Invalid module text")
        docs = module["documents"]
        require(isinstance(docs, list) and len(docs) <= 20, "Invalid mock documents")
        keys = set()
        for doc in docs:
            require(isinstance(doc, dict) and set(doc) == {"source_key", "title", "body_text", "content_sha256",
                    "source_path"}, "Invalid mock document shape")
            for field, limit in (("source_key", 30), ("title", 300), ("body_text", 20000), ("source_path", 250)):
                require(isinstance(doc[field], str) and 0 < len(doc[field].strip()) <= limit
                        and "\x00" not in doc[field], "Invalid mock document text")
            require(re.fullmatch(r"page:[1-9][0-9]{0,11}", doc["source_key"]) and doc["source_key"] not in keys
                    and re.fullmatch(fr"/api/v1/courses/{cid}/pages/[a-z0-9-]+", doc["source_path"])
                    and doc["content_sha256"] == sha256(doc["body_text"].encode()).hexdigest(),
                    "Document identity, scope or hash mismatch")
            keys.add(doc["source_key"])
            count += 1
    require(stats["modules_importable"] == len(modules) and stats["documents_importable"] == count
            and count > 0 and snapshot["content_sha256"] == content_digest(modules), "Snapshot count or content hash mismatch")
    return snapshot


def sql_json(value):
    encoded=base64.b64encode(json.dumps(value,ensure_ascii=False,allow_nan=False).encode()).decode("ascii")
    return f"convert_from(decode('{encoded}','base64'),'UTF8')::jsonb"


def emit_sync(snapshot):
    validate_snapshot(snapshot)
    return "SELECT * FROM apply_canvas_mock_snapshot(" + sql_json(snapshot) + ");"


def seal(snapshot):
    snapshot["stats"]["modules_importable"] = len(snapshot["modules"])
    snapshot["stats"]["documents_importable"] = sum(len(m["documents"]) for m in snapshot["modules"])
    snapshot["content_sha256"] = content_digest(snapshot["modules"])
    return validate_snapshot(snapshot)


def emit_regression(snapshot):
    # Produce changes from the actual freshly fetched synthetic source, and
    # test them in a transaction rolled back after the assertions.
    validate_snapshot(snapshot)
    revised = deepcopy(snapshot)
    page = revised["modules"][0]["documents"][0]
    page["body_text"] += "\nRevised synthetic learning activity."
    page["content_sha256"] = sha256(page["body_text"].encode()).hexdigest()
    seal(revised)
    retired = deepcopy(revised)
    retired["modules"][0]["documents"].pop()
    retired["modules"].pop(1)
    seal(retired)
    bad = deepcopy(snapshot)
    bad["modules"][0]["documents"][0]["content_sha256"] = "0" * 64
    return f"""
BEGIN;
CREATE TEMP TABLE canvas_sync_test_payload(name text PRIMARY KEY, payload jsonb) ON COMMIT DROP;
INSERT INTO canvas_sync_test_payload VALUES
 ('original',{sql_json(snapshot)}), ('revised',{sql_json(revised)}),
 ('retired',{sql_json(retired)}), ('invalid',{sql_json(bad)});
DO $test$
DECLARE
  before_public text;
  after_public text;
  before_runs integer;
  result record;
  target uuid;
  source_key_text text;
  prior_revision integer;
  original_body text;
  old_page_id uuid;
  original_payload jsonb;
BEGIN
  SELECT payload INTO original_payload FROM canvas_sync_test_payload WHERE name='original';
  SELECT encode(digest(COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb)::text,'sha256'),'hex')
    INTO before_public FROM learning_modules x WHERE x.source_system='synthetic';
  SELECT count(*) INTO before_runs FROM canvas_mock_sync_runs;
  SELECT * INTO result FROM apply_canvas_mock_snapshot(original_payload);
  IF result.modules_created<>0 OR result.modules_updated<>0 OR result.modules_retired<>0 OR
    result.documents_created<>0 OR result.documents_revised<>0 OR result.documents_retired<>0
  THEN RAISE EXCEPTION 'Expected existing idempotent snapshot'; END IF;
  IF (SELECT count(*) FROM canvas_mock_stage WHERE is_present AND NOT is_published) <> 4
    OR (SELECT sum(current_document_count) FROM canvas_mock_stage WHERE is_present) <> 6
  THEN RAISE EXCEPTION 'Unexpected staged inventory'; END IF;
  SELECT id INTO target FROM learning_modules WHERE source_system='canvas_mock'
    AND source_external_id=original_payload#>>'{{modules,0,source_external_id}}';
  source_key_text := original_payload#>>'{{modules,0,documents,0,source_key}}';
  SELECT id,revision,body_text INTO old_page_id,prior_revision,original_body
    FROM module_documents WHERE module_id=target AND source_key=source_key_text AND is_current;
  SELECT * INTO result FROM apply_canvas_mock_snapshot((SELECT payload FROM canvas_sync_test_payload WHERE name='revised'));
  IF result.documents_revised<>1 OR result.documents_created<>0
    OR NOT EXISTS (SELECT 1 FROM module_documents WHERE id=old_page_id AND NOT is_current AND body_text=original_body)
    OR NOT EXISTS (SELECT 1 FROM module_documents WHERE module_id=target AND source_key=source_key_text
      AND is_current AND revision=prior_revision+1 AND body_text<>original_body)
  THEN RAISE EXCEPTION 'Revision preservation failed'; END IF;
  SELECT * INTO result FROM apply_canvas_mock_snapshot((SELECT payload FROM canvas_sync_test_payload WHERE name='retired'));
  IF result.modules_retired<>1 OR result.documents_retired<>2
    OR (SELECT count(*) FROM canvas_mock_stage WHERE is_present)<>3
    OR (SELECT sum(current_document_count) FROM canvas_mock_stage WHERE is_present)<>4
  THEN RAISE EXCEPTION 'Absent module/page retirement failed'; END IF;
  SELECT * INTO result FROM apply_canvas_mock_snapshot(original_payload);
  IF (SELECT count(*) FROM canvas_mock_stage WHERE is_present AND NOT is_published)<>4
    OR (SELECT sum(current_document_count) FROM canvas_mock_stage WHERE is_present)<>6
  THEN RAISE EXCEPTION 'Reappearance failed'; END IF;
  BEGIN
    PERFORM apply_canvas_mock_snapshot((SELECT payload FROM canvas_sync_test_payload WHERE name='invalid'));
    RAISE EXCEPTION 'Invalid page hash unexpectedly accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Invalid mock page or content hash%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM canvas_mock_sync_runs)<>before_runs+4
    OR EXISTS (SELECT 1 FROM learning_modules WHERE source_system='canvas_mock' AND is_published)
  THEN RAISE EXCEPTION 'Failed sync leaked an audit row or staged content was published'; END IF;
  SELECT encode(digest(COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]'::jsonb)::text,'sha256'),'hex')
    INTO after_public FROM learning_modules x WHERE x.source_system='synthetic';
  IF before_public IS DISTINCT FROM after_public THEN RAISE EXCEPTION 'Synthetic catalogue changed'; END IF;
  IF EXISTS(SELECT 1 FROM search_module_keywords('Designing Inclusive Online Learning',50) WHERE source_system='canvas_mock')
     OR EXISTS(SELECT 1 FROM learning_modules WHERE is_published AND source_system='canvas_mock')
  THEN RAISE EXCEPTION 'Staged mock content exposed in public catalogue'; END IF;
  RAISE NOTICE 'ST-005-02: idempotency, revision history, retirement, rollback and unpublished staging passed';
END;
$test$;
ROLLBACK;
"""


def fetch_snapshot():
    with make_server(0) as server:
        thread=Thread(target=server.serve_forever,daemon=True)
        thread.start()
        try:
            return CanvasClient(f"http://127.0.0.1:{server.server_port}").snapshot()
        finally:
            server.shutdown()
            thread.join()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--regression-sql",action="store_true")
    args=parser.parse_args()
    try:
        snapshot=fetch_snapshot()
        print(emit_regression(snapshot) if args.regression_sql else emit_sync(snapshot))
    except (CanvasError,ValueError,TypeError,KeyError,OSError) as error:
        print(f"Mock staging refused: {error}",file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    main()
