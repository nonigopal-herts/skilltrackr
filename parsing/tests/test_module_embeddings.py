import base64
import hashlib
import json
import re
import unittest
import uuid

from parsing.module_embeddings import encode_texts, validate_vector
from parsing.embed_module_chunks import build_sql, make_payload


class FakeModel:
    """A deterministic fake for offline mechanics tests, not an AI model."""
    max_seq_length = 256

    def __init__(self):
        self.calls = 0

    def tokenizer(self, text, **kwargs):
        return {"input_ids": list(range(len(text.split()) + 2))}

    def encode(self, texts, **kwargs):
        self.calls += 1
        return [[1.0] + [0.0] * 383 for _ in texts]


class EmbeddingTests(unittest.TestCase):
    def test_vector_validation(self):
        result = validate_vector([1] + [0] * 383)
        self.assertEqual(len(result), 384)
        for invalid in [[1] * 383, [0] * 384, [1] * 384,
                        [float("nan")] + [0] * 383, [float("inf")] + [0] * 383,
                        [True] + [0] * 383, ["1"] + [0] * 383]:
            with self.assertRaises(ValueError):
                validate_vector(invalid)

    def test_actual_token_count_from_tokenizer(self):
        model = FakeModel()
        result = encode_texts(["hello world", "one"], model)
        self.assertEqual([r["token_count"] for r in result], [4, 3])
        self.assertEqual(len(result[0]["embedding"]), 384)
        self.assertEqual(model.calls, 1)

    def test_refuse_overlong_text(self):
        model = FakeModel()
        with self.assertRaises(ValueError):
            encode_texts(["word " * 255], model)
        self.assertEqual(model.calls, 0)

    def test_batch_output_count(self):
        class WrongCount(FakeModel):
            def encode(self, texts, **kwargs):
                return []
        with self.assertRaises(ValueError):
            encode_texts(["text"], WrongCount())


class ImportTests(unittest.TestCase):
    def fixture(self):
        text = "Database query; ' sample ' and Unicode বাংলা."
        return {"chunk_id": str(uuid.uuid4()), "document_id": str(uuid.uuid4()),
                "content": text, "content_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
                "document_sha256": "a" * 64}

    def test_empty_no_model_needed(self):
        self.assertEqual(make_payload([]), [])
        self.assertIn("embeddings_processed", build_sql([]))

    def test_reject_duplicate_and_stale_hash(self):
        item = self.fixture()
        for invalid in [[item, item], [{**item, "content_sha256": "0" * 64}],
                        [{**item, "chunk_id": "bad"}], [{**item, "document_sha256": "x"}]]:
            with self.assertRaises(ValueError):
                make_payload(invalid, FakeModel())

    def test_safe_sql_payload(self):
        item = self.fixture()
        model = FakeModel()
        sql = build_sql([item], model)
        self.assertNotIn(item["content"], sql)
        match = re.search(r"decode\('([A-Za-z0-9+/=]+)', 'base64'\)", sql)
        self.assertIsNotNone(match)
        payload = json.loads(base64.b64decode(match.group(1)))
        self.assertEqual(payload[0]["chunk_id"], item["chunk_id"])
        self.assertNotIn("content", payload[0])
        self.assertEqual(len(payload[0]["embedding"]), 384)
        self.assertEqual(model.calls, 1)


if __name__ == "__main__":
    unittest.main()
