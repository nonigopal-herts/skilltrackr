import base64
import copy
import json
import re
import unittest

from evaluation.import_review_queue import make_records, emit_sql
from evaluation.review_rag import DEFAULT_REPORT, DEFAULT_REVIEW, DEFAULT_DATASET, sha_file


class ReviewImportTests(unittest.TestCase):
    def setUp(self):
        self.report, self.review, self.dataset = [json.loads(p.read_text()) for p in
                                                  (DEFAULT_REPORT, DEFAULT_REVIEW, DEFAULT_DATASET)]
        self.report_sha, self.dataset_sha = sha_file(DEFAULT_REPORT), sha_file(DEFAULT_DATASET)

    def records(self):
        return make_records(self.report, self.review, self.dataset, self.report_sha, self.dataset_sha)

    def test_real_answered_cases_are_only_imported_items(self):
        rows = self.records()
        self.assertEqual([r["source_case_id"] for r in rows], [f"RAG-{i:03d}" for i in range(1, 6)])
        self.assertEqual(sum(len(r["original_claims"]) for r in rows), 7)
        self.assertTrue(all(r["source_report_sha256"] == self.report_sha for r in rows))
        self.assertNotIn("decision", rows[0])

    def test_non_synthetic_citation_refused(self):
        self.report["cases"][0]["citations"][0]["source_system"] = "canvas_mock"
        with self.assertRaises(ValueError):
            self.records()

    def test_forged_quotation_refused(self):
        self.report["cases"][0]["claims"][0]["quote"] = "not in the excerpt"
        with self.assertRaises(ValueError):
            self.records()

    def test_hash_mismatch_refused(self):
        self.report_sha = "f" * 64
        with self.assertRaises(ValueError):
            self.records()

    def test_safe_payload_and_conflict_verification(self):
        rows = copy.deepcopy(self.records())
        rows[0]["question"] = "Reviewer’s text: '); DROP TABLE users; --"
        sql = emit_sql(rows)
        encoded = re.search(r"decode\('([A-Za-z0-9+/=]+)','base64'\)", sql).group(1)
        self.assertEqual(json.loads(base64.b64decode(encoded)), rows)
        self.assertNotIn(rows[0]["question"], sql)
        self.assertIn("ON CONFLICT (source_run_id,source_case_id) DO NOTHING", sql)
        self.assertIn("IS DISTINCT FROM", sql)


if __name__ == "__main__":
    unittest.main()
