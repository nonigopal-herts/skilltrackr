"""Versioned technical labels, not fabricated benchmark outcomes."""
import hashlib
import json
import unittest
from pathlib import Path

from evaluation.validate_dataset import DEFAULT_DATASET, validate_dataset, validate_catalogue
from evaluation.tests.test_dataset import seed_snapshot

ROOT = Path(__file__).resolve().parents[2]
TECH = ROOT / "evaluation/datasets/skilltrackr-technical-v2.json"
V1_SHA = "daae9a8f760b776425fbadf405cd39f4ce563e182ceafb1a1d53e2fd5b2989e3"

class TechnicalDatasetTests(unittest.TestCase):
    def setUp(self):
        self.baseline = json.loads(DEFAULT_DATASET.read_text(encoding="utf-8"))
        self.data = validate_dataset(json.loads(TECH.read_text(encoding="utf-8")))

    def test_immutable_baseline_and_same_corpus(self):
        self.assertEqual(hashlib.sha256(DEFAULT_DATASET.read_bytes()).hexdigest(), V1_SHA)
        self.assertEqual(self.data["dataset_id"], self.baseline["dataset_id"])
        self.assertEqual(self.data["version"], "2.0.0")
        self.assertEqual(self.data["catalogue_manifest"], self.baseline["catalogue_manifest"])

    def test_label_counts_and_exact_source_anchors(self):
        observed = validate_catalogue(self.data, seed_snapshot())
        self.assertEqual(observed["modules"], 15)
        self.assertEqual(observed["documents"], 30)
        retrieval, rag = self.data["retrieval_cases"], self.data["rag_cases"]
        self.assertEqual(len(retrieval), 24)
        self.assertEqual(sum(bool(c["relevant_module_codes"]) for c in retrieval), 21)
        self.assertEqual(len(rag), 8)
        self.assertEqual(sum(c["expected_status"]=="answered" for c in rag), 5)

    def test_unsupported_technical_topics_and_same_question_scope_control(self):
        negatives = [c for c in self.data["retrieval_cases"] if not c["relevant_module_codes"]]
        self.assertEqual(len(negatives), 3)
        self.assertTrue(any("Rust" in c["query"] for c in negatives))
        self.assertTrue(any("BGP" in c["query"] for c in negatives))
        self.assertTrue(any("Kubernetes" in c["query"] for c in negatives))
        positive = next(c for c in self.data["rag_cases"] if c["id"]=="RAG-002")
        mismatch = next(c for c in self.data["rag_cases"] if c["id"]=="RAG-008")
        self.assertEqual(positive["question"], mismatch["question"])
        self.assertEqual(positive["scope_module_code"], "ST101")
        self.assertEqual(mismatch["scope_module_code"], "ST104")
        self.assertEqual(mismatch["expected_status"], "insufficient_evidence")
        self.assertEqual(mismatch["expected_sources"], [])

    def test_examples_use_actual_technical_sources(self):
        modules = (ROOT/"frontend/src/pages/ModuleExplorer.jsx").read_text()
        assistant = (ROOT/"frontend/src/pages/RagAssistant.jsx").read_text()
        canvas = (ROOT/"frontend/src/pages/CanvasDashboard.jsx").read_text()
        self.assertIn("'parameterised SQL'", modules)
        self.assertIn("'REST API pagination'", modules)
        for idx in ("RAG-001","RAG-002","RAG-003","RAG-006"):
            case=next(c for c in self.data["rag_cases"] if c["id"]==idx)
            self.assertIn(case["question"], assistant)
        fixture=json.loads((ROOT/"parsing/fixtures/canvas_mock_catalogue.json").read_text())
        for query in ("keyboard focus","retrieval relevance","missing values"):
            self.assertIn("'"+query+"'",canvas)
            self.assertTrue(any(p["published"] and query in p["body"].lower() for p in fixture["pages"]))

if __name__ == "__main__":
    unittest.main()
