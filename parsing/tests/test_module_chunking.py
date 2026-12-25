import base64
import hashlib
import json
import re
import unittest
import uuid

from parsing.module_chunking import chunk_text
from parsing.chunk_module_documents import build_sql, make_payload


class ChunkTextTests(unittest.TestCase):
    def test_empty_and_short(self):
        self.assertEqual(chunk_text(" \n\t "), [])
        self.assertEqual(chunk_text("SQL\n\t database"), ["SQL database"])

    def test_boundaries_and_overlap(self):
        words = [f"word{i}" for i in range(137)]
        chunks = [c.split() for c in chunk_text(" ".join(words))]
        self.assertTrue(all(1 <= len(c) <= 55 for c in chunks))
        for prev, nxt in zip(chunks, chunks[1:]):
            self.assertEqual(prev[-10:], nxt[:10])
        self.assertEqual(chunks[0] + [w for c in chunks[1:] for w in c[10:]], words)

    def test_sentence_boundary_and_determinism(self):
        text = "First example is complete. Second example gives more detail. Last example."
        result = chunk_text(text, 6, 2)
        self.assertEqual(result[0], "First example is complete. Second example")
        # A boundary within the last quarter should be selected.
        self.assertEqual(chunk_text("One two three four five. Six seven eight nine.", 6, 2)[0],
                         "One two three four five.")
        self.assertEqual(result, chunk_text(text, 6, 2))

    def test_invalid_parameters(self):
        for size, overlap in [(0, 0), (5, 5), (2, -1), (5.5, 1), (True, 0)]:
            with self.assertRaises(ValueError):
                chunk_text("text", size, overlap)
        with self.assertRaises(TypeError):
            chunk_text(None)


class ImportTests(unittest.TestCase):
    def fixture(self, text="Sample text; ' quoted ' and Unicode বাংলা."):
        return {
            "document_id": str(uuid.uuid4()),
            "body_text": text,
            "content_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(),
        }

    def test_payload_and_safe_sql(self):
        item = self.fixture("Text with SQL punctuation: '; DROP TABLE courses; -- and বাংলা.")
        payload = make_payload([item])
        self.assertEqual(payload[0]["chunks"][0]["content"], item["body_text"])
        sql = build_sql([item])
        self.assertNotIn("DROP TABLE courses", sql)
        match = re.search(r"decode\('([A-Za-z0-9+/=]+)', 'base64'\)", sql)
        self.assertIsNotNone(match)
        self.assertEqual(json.loads(base64.b64decode(match.group(1))), payload)

    def test_duplicate_and_bad_hash(self):
        item = self.fixture()
        for records in [[item, item], [{**item, "content_sha256": "0" * 64}], [], [{"document_id": "bad"}]]:
            with self.assertRaises(ValueError):
                make_payload(records)

    def test_empty_or_nul_content(self):
        for text in [" ", "bad\x00text"]:
            with self.assertRaises(ValueError):
                make_payload([self.fixture(text)])


if __name__ == "__main__":
    unittest.main()
