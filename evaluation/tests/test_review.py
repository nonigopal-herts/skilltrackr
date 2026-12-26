import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from evaluation.review_rag import (
    DEFAULT_DATASET, DEFAULT_REPORT, DEFAULT_REVIEW, sha_file,
    summarize_review, validate_review,
)


class SemanticReviewTests(unittest.TestCase):
    def setUp(self):
        self.report = json.loads(DEFAULT_REPORT.read_text())
        self.dataset = json.loads(DEFAULT_DATASET.read_text())
        self.review = json.loads(DEFAULT_REVIEW.read_text())
        self.report_sha = sha_file(DEFAULT_REPORT)
        self.dataset_sha = sha_file(DEFAULT_DATASET)

    def validate(self):
        return validate_review(self.review, self.report, self.report_sha,
                               self.dataset, self.dataset_sha)

    def test_actual_preliminary_metrics(self):
        s = summarize_review(self.review, self.validate())
        self.assertEqual(s["reviewed_answer_count"], 5)
        self.assertEqual(s["reviewed_claim_count"], 7)
        self.assertEqual(s["criterion_decisions"]["met"], 5)
        self.assertEqual(s["rubric_criterion_count"], 11)
        self.assertEqual(s["rubric_outcomes"]["fully_met"], 1)
        self.assertEqual(s["rubric_outcomes"]["partially_met"], 3)
        self.assertEqual(s["rubric_outcomes"]["not_met"], 1)
        self.assertEqual(s["excerpt_support"]["supported"], 6)
        self.assertEqual(s["excerpt_support"]["partially_supported"], 1)
        self.assertEqual(s["quotation_support"]["supported"], 1)

    def test_identity_checks(self):
        for field in ("source_report_sha256", "source_run_id", "dataset_sha256", "origin"):
            with self.subTest(field=field):
                old = self.review[field]
                self.review[field] = "wrong"
                with self.assertRaises(ValueError):
                    self.validate()
                self.review[field] = old

    def test_frozen_report_labels(self):
        self.report["cases"][0]["rubric"] = ["Changed rubric"]
        with self.assertRaises(ValueError):
            self.validate()

    def test_missing_and_duplicate_cases(self):
        original = copy.deepcopy(self.review)
        self.review["cases"].pop()
        with self.assertRaises(ValueError):
            self.validate()
        self.review = original
        self.review["cases"][-1] = copy.deepcopy(self.review["cases"][0])
        with self.assertRaises(ValueError):
            self.validate()

    def test_missing_criteria_and_duplicate_claim_indices(self):
        original = copy.deepcopy(self.review)
        self.review["cases"][0]["criterion_reviews"].pop()
        with self.assertRaises(ValueError):
            self.validate()
        self.review = original
        self.review["cases"][1]["claim_reviews"][1]["claim_index"] = 1
        with self.assertRaises(ValueError):
            self.validate()

    def test_invalid_decision_and_empty_rationale(self):
        original = copy.deepcopy(self.review)
        self.review["cases"][0]["criterion_reviews"][0]["decision"] = "pass"
        with self.assertRaises(ValueError):
            self.validate()
        self.review = original
        self.review["cases"][0]["claim_reviews"][0]["notes"] = ""
        with self.assertRaises(ValueError):
            self.validate()

    def test_supported_quote_requires_excerpt_support(self):
        item = self.review["cases"][0]["claim_reviews"][0]
        item["quotation_support"] = "supported"
        item["excerpt_support"] = "unsupported"
        with self.assertRaises(ValueError):
            self.validate()

    def test_cli_preliminary_separate_report_no_overwrite(self):
        before = sha_file(DEFAULT_REPORT)
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "quality.json"
            cmd = [sys.executable, "-B", "-m", "evaluation.review_rag",
                   "--output", str(output)]
            completed = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(completed.returncode, 0, completed.stderr)
            result = json.loads(output.read_text())
            self.assertEqual(result["review_status"], "ai_assisted_preliminary")
            self.assertFalse(result["human_review_confirmed"])
            self.assertFalse(result["independent_academic_review"])
            self.assertEqual(result["source_report_sha256"], before)
            previous = output.read_bytes()
            self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
            self.assertEqual(output.read_bytes(), previous)
        self.assertEqual(sha_file(DEFAULT_REPORT), before)

    def test_no_noninteractive_human_approval(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "human.json"
            cmd = [sys.executable, "-B", "-m", "evaluation.review_rag",
                   "--confirm-human", "--reviewer", "Test",
                   "--output", str(output)]
            result = subprocess.run(cmd, input="I REVIEWED EVERY CLAIM AND RUBRIC\n",
                                    text=True, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(output.exists())


if __name__ == "__main__":
    unittest.main()
