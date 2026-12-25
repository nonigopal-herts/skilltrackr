import base64
import json
import re
import unittest
from unittest.mock import patch

from parsing.search_module_hybrid import build_sql


class FakeEncoder:
    max_seq_length = 256

    def tokenizer(self, text, **kwargs):
        return {"input_ids": [1, 2, 3]}

    def encode(self, texts, **kwargs):
        return [[1.0] + [0.0] * 383 for _ in texts]


class HybridQueryTests(unittest.TestCase):
    def test_safe_round_trip(self):
        query = " শেখা'; DROP TABLE courses; -- "
        sql = build_sql(query, 3, FakeEncoder())
        self.assertNotIn("DROP TABLE", sql)
        encoded = re.search(r"decode\('([A-Za-z0-9+/=]+)', 'base64'\)", sql).group(1)
        self.assertEqual(base64.b64decode(encoded).decode("utf-8"), query.strip())
        vector = re.search(r"'(\[[^']+\])'::vector, 3\)", sql).group(1)
        self.assertEqual(json.loads(vector), [1.0] + [0.0] * 383)
        self.assertTrue(sql.startswith("BEGIN READ ONLY;"))
        self.assertTrue(sql.endswith("COMMIT;\n"))

    def test_invalid_input_before_inference(self):
        with patch("parsing.search_module_hybrid.encode_texts") as encoder:
            for query in ("", " ", "x" * 301, "a\x00b", None):
                with self.assertRaises(ValueError):
                    build_sql(query)
            for limit in (0, 51, True, 1.5):
                with self.assertRaises(ValueError):
                    build_sql("database", limit)
            encoder.assert_not_called()

    def test_rejects_invalid_vector(self):
        with patch("parsing.search_module_hybrid.encode_texts", return_value=[{"embedding": [0.0]*384}]):
            with self.assertRaises(ValueError):
                build_sql("database")

    def test_deterministic_output(self):
        self.assertEqual(build_sql("database", 1, FakeEncoder()),
                         build_sql("database", 1, FakeEncoder()))


if __name__ == "__main__":
    unittest.main()
