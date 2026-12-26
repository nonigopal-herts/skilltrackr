"""Dataset validation against reconstructed seed contents, not a real DB."""
import copy
import io
import json
import re
import unittest
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

from evaluation.validate_dataset import (
    DEFAULT_DATASET, hash_text, read_json, validate_catalogue, validate_dataset
)

SEED = Path(__file__).resolve().parents[2] / "backend" / "seeds" / "module_explorer.synthetic.sql"


def seed_snapshot():
    """Independent reconstruction of canonical seeded documents for author-side tests."""
    text = SEED.read_text(encoding="utf-8")
    fixtures = json.loads(re.search(r"\$st_fixture\$(.*?)\$st_fixture\$", text, re.S).group(1))
    result = {"modules": [], "documents": []}
    for fixture in fixtures:
        code = fixture["module_code"]
        mid = str(uuid5(NAMESPACE_URL, code))
        result["modules"].append({
            "module_code": code, "source_system": "synthetic", "module_id": mid,
            "title": fixture["title"], "description": fixture["description"]
        })
        overview = "\n\n".join([
            fixture["description"],
            "Learning outcomes: " + "; ".join(fixture["learning_outcomes"]),
            "Skills: " + ", ".join(fixture["skills"]),
            "Prerequisites: " + ("; ".join(fixture["prerequisites"]) or "None specified"),
            "Estimated study time: " + str(fixture["duration_minutes"]) + " minutes."
        ])
        for key, body in [("overview", overview), ("learning-guide", fixture["guide"])]:
            result["documents"].append({
                "module_code": code, "source_system": "synthetic", "module_id": mid,
                "document_id": str(uuid5(NAMESPACE_URL, code + "/" + key)), "source_key": key,
                "revision": 1, "body_text": body, "content_sha256": hash_text(body),
                "chunk_count": 1, "embedded_count": 1
            })
    return result


class DatasetTests(unittest.TestCase):
    def setUp(self):
        with DEFAULT_DATASET.open(encoding="utf-8") as handle:
            self.dataset = read_json(handle)
        self.snapshot = seed_snapshot()

    def test_versioned_dataset_and_seed_quotation_checks(self):
        result = validate_catalogue(self.dataset, self.snapshot)
        self.assertEqual(len(self.dataset["retrieval_cases"]), 24)
        self.assertEqual(len(self.dataset["rag_cases"]), 8)
        self.assertEqual(result["modules"], 15)
        self.assertEqual(result["documents"], 30)
        self.assertRegex(result["corpus_sha256"], r"^[0-9a-f]{64}$")

    def test_duplicate_keys_and_case_ids(self):
        with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
            read_json(io.StringIO('{"id":1,"id":2}'))
        self.dataset["retrieval_cases"][1]["id"] = self.dataset["retrieval_cases"][0]["id"]
        with self.assertRaisesRegex(ValueError, "duplicate retrieval case ID"):
            validate_dataset(self.dataset)

    def test_unknown_and_inconsistent_retrieval_labels(self):
        sample = self.dataset["retrieval_cases"][0]
        for labels in (["UNKNOWN"], ["ST101", "ST101"], []):
            with self.subTest(labels=labels):
                sample["relevant_module_codes"] = labels
                with self.assertRaises(ValueError):
                    validate_dataset(self.dataset)

    def test_duplicate_query_and_oversized_question(self):
        self.dataset["retrieval_cases"][1]["query"] = self.dataset["retrieval_cases"][0]["query"]
        with self.assertRaisesRegex(ValueError, "duplicate query"):
            validate_dataset(self.dataset)
        self.dataset["retrieval_cases"][1]["query"] = "x" * 301
        with self.assertRaisesRegex(ValueError, "invalid category, query"):
            validate_dataset(self.dataset)

    def test_wrong_scope_and_missing_expected_evidence(self):
        case = self.dataset["rag_cases"][1]
        self.assertEqual(case["scope_module_code"], "ST101")
        case["expected_sources"][0]["module_code"] = "ST102"
        with self.assertRaisesRegex(ValueError, "evidence outside module scope"):
            validate_dataset(self.dataset)
        case["expected_sources"] = []
        with self.assertRaisesRegex(ValueError, "rubric or evidence missing"):
            validate_dataset(self.dataset)

    def test_unsupported_case_must_not_have_invented_reference_answer(self):
        case = next(c for c in self.dataset["rag_cases"] if c["expected_status"] == "insufficient_evidence")
        case["reference_answer"] = "Unsupported answer"
        with self.assertRaisesRegex(ValueError, "unsupported question has answer labels"):
            validate_dataset(self.dataset)

    def test_fabricated_quote_fails_against_document(self):
        self.dataset["rag_cases"][0]["expected_sources"][0]["quote"] = "An invented quotation that is not in the catalogue."
        validate_dataset(self.dataset)
        with self.assertRaisesRegex(ValueError, "not an exact substring"):
            validate_catalogue(self.dataset, self.snapshot)

    def test_changed_module_or_added_mock_module_invalidates_benchmark(self):
        altered = copy.deepcopy(self.snapshot)
        altered["modules"][0]["description"] += " Changed."
        with self.assertRaisesRegex(ValueError, "inventory/metadata differs"):
            validate_catalogue(self.dataset, altered)
        extra = {**self.snapshot["modules"][0], "module_code": "MOCK001", "source_system": "canvas_mock",
                 "module_id": str(uuid5(NAMESPACE_URL, "MOCK001"))}
        self.snapshot["modules"].append(extra)
        with self.assertRaisesRegex(ValueError, "inventory/metadata differs"):
            validate_catalogue(self.dataset, self.snapshot)

    def test_changed_document_content_revision_or_missing_embeddings(self):
        for mode in ("content", "revision", "embeddings"):
            with self.subTest(mode=mode):
                altered = copy.deepcopy(self.snapshot)
                doc = altered["documents"][0]
                if mode == "content":
                    doc["body_text"] += " Changed."
                    doc["content_sha256"] = hash_text(doc["body_text"])
                elif mode == "revision":
                    doc["revision"] += 1
                else:
                    doc["embedded_count"] = 0
                with self.assertRaises(ValueError):
                    validate_catalogue(self.dataset, altered)

    def test_snapshot_order_and_environment_ids_do_not_change_fingerprint(self):
        original = validate_catalogue(self.dataset, self.snapshot)["corpus_sha256"]
        self.snapshot["modules"].reverse()
        self.snapshot["documents"].reverse()
        module_mapping = {}
        for i, row in enumerate(self.snapshot["modules"]):
            replacement = str(uuid5(NAMESPACE_URL, "other-module-" + str(i)))
            module_mapping[row["module_id"]] = replacement
            row["module_id"] = replacement
        for i, row in enumerate(self.snapshot["documents"]):
            row["module_id"] = module_mapping[row["module_id"]]
            row["document_id"] = str(uuid5(NAMESPACE_URL, "other-document-" + str(i)))
        self.assertEqual(original, validate_catalogue(self.dataset, self.snapshot)["corpus_sha256"])


if __name__ == "__main__":
    unittest.main()
