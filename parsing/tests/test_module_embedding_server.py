import json
from http.server import HTTPServer
from threading import Thread
import unittest
from urllib.request import Request, urlopen
from urllib.error import HTTPError

from parsing.module_embedding_server import make_handler
from parsing.module_embeddings import MODEL_NAME, MODEL_REVISION


class FakeEncoder:
    max_seq_length = 256

    def tokenizer(self, text, **kwargs):
        return {"input_ids": [1] * (257 if text == "too long" else 3)}

    def encode(self, texts, **kwargs):
        return [[1.0] + [0.0] * 383 for _ in texts]


class EmbeddingServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), make_handler(FakeEncoder()))
        cls.thread = Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()

    def post(self, body):
        req = Request(self.base + "/embed", json.dumps(body).encode(), {"Content-Type": "application/json"})
        with urlopen(req, timeout=5) as response:
            return json.load(response)

    def test_health_and_embedding(self):
        with urlopen(self.base + "/health", timeout=5) as response:
            self.assertEqual(json.load(response)["status"], "ok")
        result = self.post({"query": "semantic search"})
        self.assertEqual(result["embedding"], [1.0] + [0.0] * 383)
        self.assertEqual(result["model"], MODEL_NAME)
        self.assertEqual(result["revision"], MODEL_REVISION)

    def test_rejects_invalid_queries(self):
        for body in ({}, {"query": ""}, {"query": 123}, {"query": "x" * 301}):
            with self.assertRaises(HTTPError) as error:
                self.post(body)
            self.assertEqual(error.exception.code, 400)

    def test_token_limit(self):
        with self.assertRaises(HTTPError) as error:
            self.post({"query": "too long"})
        self.assertEqual(error.exception.code, 422)


if __name__ == "__main__":
    unittest.main()
