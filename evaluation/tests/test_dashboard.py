import copy
import unittest

from evaluation import build_dashboard as dashboard


class DashboardSnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        inputs = dict(dataset=dashboard.DATASET, retrieval=dashboard.RETRIEVAL, rag=dashboard.RAG,
                      quality=dashboard.QUALITY, review=dashboard.REVIEW)
        cls.data = {key: dashboard.read(path) for key, path in inputs.items()}
        cls.hashes = {key: dashboard.sha_file(path) for key, path in inputs.items()}

    def setUp(self):
        self.args = copy.deepcopy(self.data)
        self.args["hashes"] = self.hashes.copy()

    def build(self):
        return dashboard.build_snapshot(**self.args)

    def test_actual_snapshot_includes_all_measured_cases(self):
        snapshot = self.build()
        self.assertEqual(len(snapshot["retrieval"]["cases"]), 24)
        self.assertEqual(len(snapshot["rag"]["cases"]), 8)
        self.assertEqual(snapshot["retrieval"]["summary"]["hybrid"]["cutoffs"]["5"]["recall"], 1)
        self.assertEqual(snapshot["rag"]["summary"]["status_matches"], 8)
        self.assertEqual(snapshot["quality"]["summary"]["quotation_support"]["supported"], 1)
        self.assertFalse(snapshot["quality"]["human_review_confirmed"])

    def test_no_raw_request_ids_or_internal_document_ids(self):
        result = self.build()
        for c in result["rag"]["cases"]:
            self.assertNotIn("request_id", c)
            for cite in c["citations"]:
                self.assertNotIn("document_id", cite)
                self.assertNotIn("module_id", cite)

    def test_report_corpus_and_dataset_mismatch(self):
        self.args["retrieval"]["dataset_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.build()
        self.args = copy.deepcopy(self.data)
        self.args["hashes"] = self.hashes.copy()
        self.args["rag"]["corpus"]["corpus_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.build()

    def test_tampered_ranking_and_summary(self):
        self.args["retrieval"]["cases"][0]["methods"]["keyword"]["ranked_module_codes"] = []
        with self.assertRaises(ValueError):
            self.build()
        self.args = copy.deepcopy(self.data)
        self.args["hashes"] = self.hashes.copy()
        self.args["retrieval"]["summary"]["hybrid"]["cutoffs"]["5"]["recall"] = 0
        with self.assertRaises(ValueError):
            self.build()

    def test_missing_case_and_drifted_labels(self):
        self.args["retrieval"]["cases"].pop()
        with self.assertRaises(ValueError):
            self.build()
        self.args = copy.deepcopy(self.data)
        self.args["hashes"] = self.hashes.copy()
        self.args["retrieval"]["cases"][0]["query"] = "Unlabelled query"
        with self.assertRaises(ValueError):
            self.build()

    def test_false_approval_and_tampered_quality_counts(self):
        self.args["quality"]["human_review_confirmed"] = True
        with self.assertRaises(ValueError):
            self.build()
        self.args = copy.deepcopy(self.data)
        self.args["hashes"] = self.hashes.copy()
        self.args["quality"]["summary"]["quotation_support"]["supported"] = 7
        with self.assertRaises(ValueError):
            self.build()

    def test_non_synthetic_citation_refused(self):
        self.args["rag"]["cases"][0]["citations"][0]["source_system"] = "canvas"
        with self.assertRaises(ValueError):
            self.build()

    def test_wrong_quality_report_identity(self):
        self.args["quality"]["source_report_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            self.build()


if __name__ == "__main__":
    unittest.main()
