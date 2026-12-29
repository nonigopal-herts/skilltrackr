"""Checks for the frozen technical run and explicit preliminary judgments."""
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

ROOT = Path(__file__).resolve().parents[1]
REPORT = ROOT / "reports/rag-technical-v2.json"
DATASET = ROOT / "datasets/skilltrackr-technical-v2.json"
REVIEW = ROOT / "reviews/rag-technical-v2-assisted.json"


class TechnicalReviewTests(unittest.TestCase):
    def setUp(self):
        self.report = json.loads(REPORT.read_text())
        self.dataset = json.loads(DATASET.read_text())
        self.review = json.loads(REVIEW.read_text())

    def validate(self):
        return validate_review(self.review, self.report, sha_file(REPORT),
                               self.dataset, sha_file(DATASET))

    def test_frozen_actual_run(self):
        self.assertEqual(sha_file(REPORT), "20eed01c6bebff7d76fd1adf68ed74a4043ee8dce04a6a9bb2a007062814080d")
        self.assertEqual(sha_file(DATASET), "fe7781b06985b6416087a3ba44df4daaf186d4fd144970c81d57fc3419810ac6")
        self.assertEqual(self.report["run_id"], "0e315f27-9cfd-4b4d-99da-b24cac495edb")
        self.assertEqual(set(self.validate()), {f"RAG-{i:03}" for i in range(1, 6)})
        self.assertEqual(sum(c["observed_status"] == "insufficient_evidence"
                             for c in self.report["cases"]), 3)

    def test_preliminary_metrics_and_actual_quotes(self):
        answered = self.validate()
        result = summarize_review(self.review, answered)
        self.assertEqual(result["reviewed_answer_count"], 5)
        self.assertEqual(result["reviewed_claim_count"], 5)
        self.assertEqual(result["rubric_criterion_count"], 11)
        self.assertEqual(result["criterion_decisions"]["met"], 10)
        self.assertEqual(result["rubric_outcomes"]["fully_met"], 4)
        self.assertEqual(result["rubric_outcomes"]["partially_met"], 1)
        self.assertEqual(result["excerpt_support"]["supported"], 5)
        self.assertEqual(result["quotation_support"]["supported"], 0)
        self.assertEqual(result["quotation_support"]["unsupported"], 5)
        for case in answered.values():
            citations = {c["id"]: c for c in case["citations"]}
            for claim in case["claims"]:
                self.assertIn(claim["quote"], citations[claim["citation_id"]]["excerpt"])

    def test_version_mismatch_and_incomplete_review_refused(self):
        with self.assertRaises(ValueError):
            validate_review(self.review, json.loads(DEFAULT_REPORT.read_text()),
                            sha_file(DEFAULT_REPORT), json.loads(DEFAULT_DATASET.read_text()),
                            sha_file(DEFAULT_DATASET))
        with self.assertRaises(ValueError):
            validate_review(json.loads(DEFAULT_REVIEW.read_text()), self.report,
                            sha_file(REPORT), self.dataset, sha_file(DATASET))
        self.review["cases"].pop()
        with self.assertRaises(ValueError):
            self.validate()

    def test_no_human_approval_or_report_overwrite(self):
        paths = (REPORT, DATASET, REVIEW, DEFAULT_REPORT, DEFAULT_DATASET, DEFAULT_REVIEW)
        before = [sha_file(p) for p in paths]
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "quality.json"
            cmd = [sys.executable, "-B", "-m", "evaluation.review_rag",
                   "--report", str(REPORT), "--dataset", str(DATASET),
                   "--review", str(REVIEW), "--output", str(out)]
            first = subprocess.run(cmd, capture_output=True, text=True)
            self.assertEqual(first.returncode, 0, first.stderr)
            data = json.loads(out.read_text())
            self.assertEqual(data["review_status"], "ai_assisted_preliminary")
            self.assertFalse(data["human_review_confirmed"])
            self.assertFalse(data["independent_academic_review"])
            self.assertEqual(data["source_report_sha256"], before[0])
            previous = out.read_bytes()
            self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
            self.assertEqual(out.read_bytes(), previous)
        self.assertEqual([sha_file(p) for p in paths], before)


if __name__ == "__main__":
    unittest.main()
