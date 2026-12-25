import json
import re
import unittest

from parsing.search_module_semantic import build_sql


class FakeEncoder:
    max_seq_length = 256

    def tokenizer(self, text, **kwargs):
        return {"input_ids": [1, 2, 3]}

    def encode(self, texts, **kwargs):
        return [[1.0] + [0.0] * 383 for _ in texts]


class SemanticQueryTests(unittest.TestCase):
    def test_vector_only_transport(self):
        query = "find related documents'; DROP TABLE courses; --"
        sql = build_sql(query, 3, FakeEncoder())
        self.assertNotIn(query, sql)
        self.assertNotIn("DROP TABLE", sql)
        match = re.search(r"search_module_semantic\('(\[[^']+\])'::vector, 3\)", sql)
        self.assertIsNotNone(match)
        self.assertEqual(len(json.loads(match.group(1))), 384)
        self.assertIn("BEGIN READ ONLY", sql)

    def test_invalid_query(self):
        for q in ["", " ", "x" * 301, "\x00", None]:
            with self.assertRaises(ValueError):
                build_sql(q, model=FakeEncoder())

    def test_invalid_limit(self):
        for limit in [0, 51, True, 1.5]:
            with self.assertRaises(ValueError):
                build_sql("database", limit, FakeEncoder())

    def test_deterministic_fake_encoder(self):
        self.assertEqual(build_sql("database", model=FakeEncoder()),
                         build_sql("database", model=FakeEncoder()))


if __name__ == "__main__":
    unittest.main()
