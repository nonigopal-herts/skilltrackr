import json
import tempfile
import unittest
from pathlib import Path
from http.server import HTTPServer
from threading import Thread
from urllib.request import Request, urlopen
from urllib.error import HTTPError

import fitz
from docx import Document
from parsing.legacy_resume import extract_skills, load_skill_patterns, parse_resume
from parsing.module_embedding_server import make_handler
from parsing.tests.test_module_embedding_server import FakeEncoder


class LegacyTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.patterns = load_skill_patterns()
        with fitz.open() as doc:
            page = doc.new_page()
            page.insert_text((50, 50), "JavaScript React.js Python PostgreSQL")
            doc.save(self.root / "cv.pdf")
        doc = Document()
        doc.add_paragraph("JavaScript React.js Python PostgreSQL")
        doc.save(self.root / "cv.docx")

    def tearDown(self):
        self.directory.cleanup()

    def test_boundaries_and_synonyms(self):
        names = {item["name"] for item in extract_skills("JavaScript React.js Node.js draws Python SQL.", self.patterns)}
        self.assertTrue({"JavaScript", "React", "Node.js", "Python", "SQL"} <= names)
        self.assertNotIn("Java", names)
        self.assertNotIn("AWS", names)

    def test_pdf_and_docx(self):
        for file in ("cv.pdf", "cv.docx"):
            data = parse_resume(self.root, str(self.root / file), self.patterns)
            self.assertGreater(data["stats"]["chars"], 0)
            self.assertTrue({"JavaScript", "React", "Python", "PostgreSQL"} <= {x["name"] for x in data["skills"]})

    def test_paths_and_bad_document(self):
        (self.root / "bad.pdf").write_text("not a PDF")
        for path in (str(self.root.parent / "other.pdf"), "cv.pdf", str(self.root / "bad.pdf")):
            with self.assertRaises(Exception):
                parse_resume(self.root, path, self.patterns)

    def test_real_http_contract_both_features(self):
        server = HTTPServer(("127.0.0.1", 0), make_handler(FakeEncoder(), self.root))
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def post(route, payload):
            request = Request(f"http://127.0.0.1:{server.server_port}" + route,
                              json.dumps(payload).encode(), {"Content-Type": "application/json"})
            with urlopen(request, timeout=5) as response:
                return json.load(response)
        try:
            self.assertEqual(len(post("/embed", {"query": "React"})["embedding"]), 384)
            self.assertEqual(len(post("/embed", {"texts": ["React", "Python"]})["vectors"]), 2)
            self.assertTrue(post("/parse-resume", {"file_path": str(self.root / "cv.pdf")})["skills"])
            self.assertTrue(post("/parse-resume", {"file_path": str(self.root / "cv.docx")})["skills"])
            for route, payload, status in (
                ("/embed", {"query": "too long"}, 422),
                ("/embed", {"texts": ["a"] * 17}, 400),
                ("/parse-resume", {"file_path": "/etc/passwd"}, 422),
            ):
                with self.assertRaises(HTTPError) as exc:
                    post(route, payload)
                self.assertEqual(exc.exception.code, status)
        finally:
            server.shutdown(); thread.join(); server.server_close()

if __name__ == "__main__":
    unittest.main()
