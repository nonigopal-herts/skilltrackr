import base64
import json
import re
import unittest
from unittest.mock import patch

from parsing.search_rag_evidence import build_sql


class FakeEncoder:
    max_seq_length = 256

    def tokenizer(self, text, **kwargs):
        return {"input_ids": [1, 2, 3]}

    def encode(self, texts, **kwargs):
        return [[1.0] + [0.0] * 383 for _ in texts]


class RagEvidenceQueryTests(unittest.TestCase):
    def test_query_transport(self):
        query = "শেখা'; DROP TABLE module_chunks; --"
        sql = build_sql(query, 6, model=FakeEncoder())
        self.assertNotIn("DROP TABLE", sql)
        encoded = re.search(r"decode\('([A-Za-z0-9+/=]+)', 'base64'\)", sql).group(1)
        self.assertEqual(base64.b64decode(encoded).decode(), query)
        vector = re.search(r"'(\[[^']+\])'::vector, 6, NULL::uuid", sql).group(1)
        self.assertEqual(json.loads(vector), [1.0] + [0.0] * 383)
        self.assertTrue(sql.startswith("BEGIN READ ONLY;"))

    def test_optional_scope(self):
        sql = build_sql("database", 3, "00000000-0000-0000-0000-000000000001", FakeEncoder())
        self.assertIn(", 3, '00000000-0000-0000-0000-000000000001'::uuid", sql)

    def test_validation_before_embedding(self):
        with patch("parsing.search_rag_evidence.encode_texts") as encoder:
            for q in ("", " ", "x" * 301, "x\x00", None):
                with self.assertRaises(ValueError):
                    build_sql(q)
            for limit in (0, 13, True, "5"):
                with self.assertRaises(ValueError):
                    build_sql("database", limit)
            for scope in ("'; DROP TABLE courses; --", "", 13):
                with self.assertRaises(ValueError):
                    build_sql("database", module_id=scope)
            encoder.assert_not_called()

    def test_invalid_embedding(self):
        with patch("parsing.search_rag_evidence.encode_texts", return_value=[{"embedding": [0.0] * 384}]):
            with self.assertRaises(ValueError):
                build_sql("database")


if __name__ == "__main__":
    unittest.main()
