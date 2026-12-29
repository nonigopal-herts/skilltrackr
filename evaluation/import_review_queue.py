"""Emit safe SQL to import only the real saved synthetic RAG evaluation answers."""
import argparse
import base64
import json
import sys

from .review_rag import DEFAULT_REPORT, DEFAULT_REVIEW, DEFAULT_DATASET, validate_review, sha_file
from .validate_dataset import require

INPUTS = {
    "1.0.0": (DEFAULT_REPORT, DEFAULT_REVIEW, DEFAULT_DATASET),
    "2.0.0": (
        DEFAULT_REPORT.parent / "rag-technical-v2.json",
        DEFAULT_REVIEW.parent / "rag-technical-v2-assisted.json",
        DEFAULT_DATASET.parent / "skilltrackr-technical-v2.json",
    ),
}


def make_records(report, review, dataset, report_sha, dataset_sha):
    answered = validate_review(review, report, report_sha, dataset, dataset_sha)
    expected = {c["id"] for c in dataset["rag_cases"] if c["expected_status"] == "answered"}
    require(set(answered) == expected, "Only verified expected-answerable cases may enter this queue")
    records = []
    for cid, c in sorted(answered.items()):
        require(all(s["source_system"] == "synthetic" for s in c["citations"]), "Non-synthetic source refused")
        require(all(any(s["id"] == claim["citation_id"] and claim["quote"] in s["excerpt"]
                        for s in c["citations"]) for claim in c["claims"]), "Exact original quote not found")
        records.append(dict(source_run_id=report["run_id"], source_case_id=cid,
                            source_report_sha256=report_sha, dataset_sha256=dataset_sha,
                            question=c["question"], reference_answer=c["reference_answer"],
                            rubric=c["rubric"], original_claims=c["claims"], original_citations=c["citations"]))
    return records


def emit_sql(records):
    # Only base64 characters enter the SQL string literal. Never interpolate
    # questions, generated model text or citation contents into raw SQL.
    payload = base64.b64encode(json.dumps(records, ensure_ascii=False, allow_nan=False).encode()).decode("ascii")
    return f"""
SELECT pg_advisory_xact_lock(72810006);
CREATE TEMP TABLE review_import_payload ON COMMIT DROP AS
SELECT * FROM jsonb_to_recordset(convert_from(decode('{payload}','base64'),'UTF8')::jsonb) AS p(
  source_run_id uuid, source_case_id text, source_report_sha256 text, dataset_sha256 text,
  question text, reference_answer text, rubric text[], original_claims jsonb, original_citations jsonb
);
INSERT INTO rag_review_items(source_run_id,source_case_id,source_report_sha256,dataset_sha256,
  question,reference_answer,rubric,original_claims,original_citations)
SELECT source_run_id,source_case_id,source_report_sha256,dataset_sha256,
  question,reference_answer,rubric,original_claims,original_citations FROM review_import_payload
ON CONFLICT (source_run_id,source_case_id) DO NOTHING;
DO $verify$
BEGIN
  IF EXISTS (
    SELECT 1 FROM review_import_payload p
    LEFT JOIN rag_review_items i USING (source_run_id,source_case_id)
    WHERE i.id IS NULL OR (i.source_report_sha256,i.dataset_sha256,i.question,i.reference_answer,
      i.rubric,i.original_claims,i.original_citations) IS DISTINCT FROM
      (p.source_report_sha256,p.dataset_sha256,p.question,p.reference_answer,
       p.rubric,p.original_claims,p.original_citations)
  ) THEN RAISE EXCEPTION 'Existing frozen review item differs from report'; END IF;
END;
$verify$;
SELECT count(*) AS verified_review_items FROM review_import_payload;
"""


def load_records(version):
    paths = INPUTS[version]
    before = [sha_file(p) for p in paths]
    report, review, dataset = (json.loads(p.read_text(encoding="utf-8")) for p in paths)
    require(dataset["version"] == version, "Selected dataset version mismatch")
    records = make_records(report, review, dataset, before[0], before[2])
    require(before == [sha_file(p) for p in paths], "Source changed during import")
    return records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset-version", choices=[*INPUTS, "all"], default="1.0.0")
    args = parser.parse_args()
    try:
        versions = list(INPUTS) if args.dataset_version == "all" else [args.dataset_version]
        # Build and validate both sets before emitting any SQL; one transaction
        # imports both, preserving every already-recorded decision.
        records = [record for version in versions for record in load_records(version)]
        require(len({(r["source_run_id"], r["source_case_id"]) for r in records}) == len(records),
                "Duplicate run/case identities")
        print(emit_sql(records))
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print(f"Review import refused: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
