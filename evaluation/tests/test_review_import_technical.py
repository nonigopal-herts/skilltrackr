"""Review queue imports both frozen real runs, without creating decisions."""
import base64
import json
import re
import subprocess
import sys
import unittest

from evaluation.import_review_queue import INPUTS, load_records, make_records
from evaluation.review_rag import sha_file


class TechnicalReviewImportTests(unittest.TestCase):
    def test_two_distinct_frozen_runs(self):
        original = load_records("1.0.0")
        technical = load_records("2.0.0")
        self.assertEqual(len(original), 5)
        self.assertEqual(len(technical), 5)
        self.assertEqual(sum(len(row["original_claims"]) for row in technical), 5)
        self.assertEqual({r["source_case_id"] for r in original},
                         {r["source_case_id"] for r in technical})
        self.assertEqual(len({(r["source_run_id"], r["source_case_id"])
                              for r in original + technical}), 10)
        self.assertNotEqual(original[0]["dataset_sha256"], technical[0]["dataset_sha256"])
        self.assertIn("SQL", technical[1]["question"])
        self.assertTrue(all("decision" not in r and "reviewer_id" not in r
                            for r in original + technical))

    def test_wrong_review_and_non_synthetic_source_refused(self):
        report_path, _, dataset_path = INPUTS["2.0.0"]
        report = json.loads(report_path.read_text())
        dataset = json.loads(dataset_path.read_text())
        wrong_review = json.loads(INPUTS["1.0.0"][1].read_text())
        with self.assertRaises(ValueError):
            make_records(report, wrong_review, dataset, sha_file(report_path), sha_file(dataset_path))
        report["cases"][0]["citations"][0]["source_system"] = "canvas_mock"
        review = json.loads(INPUTS["2.0.0"][1].read_text())
        with self.assertRaises(ValueError):
            make_records(report, review, dataset, sha_file(report_path), sha_file(dataset_path))

    def test_cli_all_validates_once_and_preserves_legacy_default(self):
        for args, expected in [([], 5), (["--dataset-version", "all"], 10),
                               (["--dataset-version", "2.0.0"], 5)]:
            with self.subTest(args=args):
                result = subprocess.run([sys.executable, "-B", "-m", "evaluation.import_review_queue", *args],
                                        text=True, capture_output=True, check=True)
                encoded = re.search(r"decode\('([A-Za-z0-9+/=]+)','base64'\)", result.stdout).group(1)
                records = json.loads(base64.b64decode(encoded))
                self.assertEqual(len(records), expected)
                self.assertNotIn("INSERT INTO rag_review_decisions", result.stdout)
                self.assertIn("ON CONFLICT (source_run_id,source_case_id) DO NOTHING", result.stdout)
                self.assertIn("IS DISTINCT FROM", result.stdout)


if __name__ == "__main__":
    unittest.main()
