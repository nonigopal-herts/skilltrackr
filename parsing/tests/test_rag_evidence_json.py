import unittest
from unittest.mock import patch

from parsing.search_rag_evidence import build_sql


class EvidenceJsonTests(unittest.TestCase):
    def test_full_evidence_json_is_ordered_and_read_only(self):
        with patch("parsing.search_rag_evidence.encode_texts",
                   return_value=[{"embedding": [1.0] + [0.0] * 383}]):
            sql = build_sql("semantic search'; DROP TABLE courses; --", as_json=True)
        self.assertIn("json_agg(e ORDER BY e.hybrid_score DESC", sql)
        self.assertIn("'[]'::json", sql)
        self.assertNotIn("DROP TABLE", sql)
        self.assertNotIn("left(excerpt", sql)
        self.assertTrue(sql.startswith("BEGIN READ ONLY;"))
        self.assertTrue(sql.endswith("COMMIT;\n"))


if __name__ == "__main__":
    unittest.main()
