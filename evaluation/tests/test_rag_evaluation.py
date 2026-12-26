"""Independent synthetic fixtures for evaluation logic, not actual LLM scores."""
import copy
import unittest
from uuid import NAMESPACE_URL, uuid5

from evaluation.rag_metrics import MODEL_ALIAS, assess_case, summarize, verify_chunk_snapshot
from evaluation.run_rag import evaluate
from evaluation.tests.test_dataset import seed_snapshot
from evaluation.validate_dataset import DEFAULT_DATASET, read_json

REQUEST_ID = str(uuid5(NAMESPACE_URL, "rag-evaluation-test-request"))


class RagEvaluationTests(unittest.TestCase):
    def setUp(self):
        with DEFAULT_DATASET.open(encoding="utf-8") as handle:
            self.dataset = read_json(handle)
        self.snapshot = seed_snapshot()
        self.rows = [
            {"document_id": d["document_id"], "chunk_id": str(uuid5(NAMESPACE_URL, d["document_id"])),
             "chunk_index": 0, "excerpt": " ".join(d["body_text"].split())}
            for d in self.snapshot["documents"]
        ]
        self.chunks, self.fingerprint = verify_chunk_snapshot(self.snapshot, self.rows)
        self.cases = {c["id"]: c for c in self.dataset["rag_cases"]}

    def diagnostics(self, called):
        return {
            "candidate_count": 2, "selected_count": 1 if called else 0,
            "retrieval_ms": 12, "model_called": called, "model": MODEL_ALIAS if called else None,
            "generation_ms": 100 if called else None, "total_ms": 115 if called else 12,
            "usage": {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120} if called else None
        }

    def answer(self, code="ST106", source_key="learning-guide", quote=None):
        doc = next(d for d in self.snapshot["documents"] if d["module_code"] == code and d["source_key"] == source_key)
        chunk = next(c for c in self.rows if c["document_id"] == doc["document_id"])
        module = next(m for m in self.snapshot["modules"] if m["module_id"] == doc["module_id"])
        return {
            "request_id": REQUEST_ID, "status": "answered", "human_review_required": True,
            "validation": "citation_identity_and_quote_only",
            "claims": [{"text": "Illustrative fixture claim.", "citation_id": "E1", "quote": quote or chunk["excerpt"][:70]}],
            "citations": [{
                "id": "E1", "module_id": doc["module_id"], "module_code": code, "module_title": module["title"],
                "source_system": doc["source_system"], "document_id": doc["document_id"],
                "document_revision": doc["revision"], "document_title": "Test document",
                "document_sha256": doc["content_sha256"], "source_key": source_key, "source_url": None,
                "chunk_id": chunk["chunk_id"], "chunk_index": 0, "excerpt": chunk["excerpt"],
                "keyword_score": 0.2, "semantic_score": 0.6, "hybrid_score": 0.03
            }],
            "diagnostics": self.diagnostics(True)
        }

    def abstention(self, called=False):
        return {
            "request_id": REQUEST_ID, "status": "insufficient_evidence",
            "reason": "model_abstained" if called else "no_relevant_context",
            "claims": [], "citations": [], "diagnostics": self.diagnostics(called)
        }

    def evaluate_one(self, case_id, body, http=200):
        return assess_case(self.cases[case_id], http, body, 125.5, self.snapshot, self.chunks)

    def test_verified_answer_requires_actual_chunk_and_human_review(self):
        result = self.evaluate_one("RAG-001", self.answer())
        self.assertEqual(result["observed_status"], "answered")
        self.assertTrue(result["citation_check"] and result["status_match"])
        self.assertEqual(result["source_alignment"]["expected_source_recall"], 1)
        self.assertEqual(result["source_alignment"]["expected_anchor_coverage"], 1)
        self.assertEqual(result["human_review"]["status"], "pending")
        # Structural success must not create a semantic correctness score.
        self.assertIsNone(result["human_review"]["correctness"])
        self.assertIsNone(result["human_review"]["groundedness"])

    def test_bad_chunk_id_hash_excerpt_quote_and_missing_review_rejected(self):
        payloads = []
        for field, invalid in [
            ("chunk_id", str(uuid5(NAMESPACE_URL, "absent"))),
            ("document_sha256", "0" * 64),
            ("document_revision", 2),
            ("chunk_index", 1),
            ("excerpt", "An invented passage."),
            ("module_code", "ST101")
        ]:
            payload = self.answer()
            payload["citations"][0][field] = invalid
            payloads.append(payload)
        payload = self.answer()
        payload["claims"][0]["quote"] = "A completely invented quotation."
        payloads.append(payload)
        payloads.append({**self.answer(), "human_review_required": False})
        for payload in payloads:
            with self.subTest(payload=payload):
                result = self.evaluate_one("RAG-001", payload)
                self.assertEqual(result["observed_status"], "invalid_response")
                self.assertIs(result["citation_check"], False)
                self.assertEqual(result["claims"], [])
                self.assertEqual(result["citations"], [])

    def test_scope_violation_fails_closed(self):
        result = self.evaluate_one("RAG-002", self.answer("ST106"))
        self.assertEqual(result["observed_status"], "invalid_response")
        self.assertIn("scope", result["reason"])

    def test_expected_source_alignment_separate_from_structural_validity(self):
        result = self.evaluate_one("RAG-001", self.answer("ST108"))
        self.assertTrue(result["citation_check"])
        self.assertEqual(result["source_alignment"]["expected_source_precision"], 0)
        self.assertEqual(result["source_alignment"]["expected_source_recall"], 0)
        self.assertIsNone(result["human_review"]["groundedness"])

    def test_abstention_and_false_abstention(self):
        for called in (False, True):
            expected = self.evaluate_one("RAG-006", self.abstention(called))
            incorrect = self.evaluate_one("RAG-001", self.abstention(called))
            self.assertTrue(expected["status_match"])
            self.assertFalse(incorrect["status_match"])
            self.assertIsNone(expected["citation_check"])
        bad = self.abstention()
        bad["claims"] = self.answer()["claims"]
        self.assertEqual(self.evaluate_one("RAG-006", bad)["observed_status"], "invalid_response")

    def test_unsupported_answer_and_http_errors_not_abstention_credit(self):
        wrong = self.evaluate_one("RAG-006", self.answer())
        self.assertEqual(wrong["observed_status"], "answered")
        self.assertFalse(wrong["status_match"])
        self.assertEqual(wrong["human_review"]["status"], "pending")
        for http, code, observed in [
            (502, "INVALID_MODEL_OUTPUT", "validation_rejected"),
            (503, "LOCAL_MODEL_UNAVAILABLE", "technical_error"),
            (504, "LOCAL_MODEL_TIMEOUT", "technical_error")
        ]:
            result = self.evaluate_one("RAG-006", {"error": {"code": code, "message": "Do not retain"}}, http)
            self.assertEqual(result["observed_status"], observed)
            self.assertFalse(result["status_match"])
            self.assertEqual(result["reason"], code)

    def test_chunk_snapshot_rejects_missing_duplicate_or_modified_content(self):
        for rows in [
            self.rows[:-1], self.rows + [self.rows[0]],
            [{**self.rows[0], "excerpt": "Fabricated chunk."}] + self.rows[1:]
        ]:
            with self.assertRaises(ValueError):
                verify_chunk_snapshot(self.snapshot, rows)
        _, reordered = verify_chunk_snapshot(self.snapshot, list(reversed(self.rows)))
        self.assertEqual(reordered, self.fingerprint)

    def test_summary_counts_errors_separately(self):
        good = self.evaluate_one("RAG-001", self.answer())
        correct_abstention = self.evaluate_one("RAG-006", self.abstention())
        false_abstention = self.evaluate_one("RAG-002", self.abstention())
        unexpected = self.evaluate_one("RAG-007", self.answer())
        rejected = self.evaluate_one("RAG-008", {"error": {"code": "INVALID_MODEL_OUTPUT"}}, 502)
        malformed = self.evaluate_one("RAG-003", {**self.answer(), "human_review_required": False})
        summary = summarize([good, correct_abstention, false_abstention, unexpected, rejected, malformed])
        self.assertEqual(summary["status_matches"], 2)
        self.assertEqual(summary["unsupported_abstained"], 1)
        self.assertEqual(summary["false_abstentions"], 1)
        self.assertEqual(summary["unexpected_answers"], 1)
        self.assertEqual(summary["observed"]["validation_rejected"], 1)
        self.assertEqual(summary["answered_payloads"], 3)
        self.assertEqual(summary["structurally_verified_answers"], 2)
        self.assertEqual(summary["human_review_pending"], 2)
        self.assertIsNone(summary["semantic_correctness_rate"])
        self.assertIsNone(summary["semantic_groundedness_rate"])

    def test_all_eight_cases_measured_once_with_scope(self):
        calls = []
        lookup = {(c["question"], c["scope_module_code"]): c for c in self.dataset["rag_cases"]}
        by_id = {m["module_id"]: m["module_code"] for m in self.snapshot["modules"]}

        def requester(question, module_id):
            calls.append((question, module_id))
            case = lookup[question, by_id.get(module_id)]
            if case["expected_status"] == "insufficient_evidence":
                return 200, self.abstention(), 25
            label = case["expected_sources"][0]
            return 200, self.answer(label["module_code"], label["source_key"], label["quote"]), 100

        results = evaluate(self.dataset, self.snapshot, self.rows, requester=requester)
        self.assertEqual(len(calls), 8)
        self.assertEqual(results["summary"]["status_matches"], 8)
        self.assertEqual(results["summary"]["human_review_pending"], 5)
        self.assertEqual(sum(module_id is not None for _, module_id in calls), 4)
        self.assertEqual(results["corpus"]["chunk_snapshot_sha256"], self.fingerprint)

    def test_bad_corpus_refused_before_requesting_model(self):
        changed = copy.deepcopy(self.snapshot)
        changed["documents"][0]["revision"] += 1
        def unexpected(*args):
            self.fail("RAG must not run against changed corpus")
        with self.assertRaises(ValueError):
            evaluate(self.dataset, changed, self.rows, requester=unexpected)


if __name__ == "__main__":
    unittest.main()
