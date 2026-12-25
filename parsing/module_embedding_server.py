"""Loopback-only local embedding HTTP service for Module Explorer."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import sys

from .module_embeddings import MODEL_NAME, MODEL_REVISION, encode_texts, load_model


def make_handler(model):
    class Handler(BaseHTTPRequestHandler):
        def setup(self):
            self.request.settimeout(15)
            super().setup()

        def log_message(self, *_args):
            # Never log search text or request bodies.
            pass

        def respond(self, status, body):
            data = json.dumps(body, allow_nan=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self):
            if self.path == "/health":
                self.respond(200, {"status": "ok", "model": MODEL_NAME, "revision": MODEL_REVISION})
            else:
                self.respond(404, {"error": "Not found"})

        def do_POST(self):
            if self.path != "/embed":
                self.respond(404, {"error": "Not found"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 1 <= size <= 8192 or self.headers.get_content_type() != "application/json":
                    raise ValueError("Invalid body")
                body = json.loads(self.rfile.read(size))
                q = body.get("query") if isinstance(body, dict) else None
                if not isinstance(q, str) or not 1 <= len(q.strip()) <= 300 or "\x00" in q:
                    raise ValueError("Invalid query")
                q = q.strip()
            except (ValueError, UnicodeError, OSError):
                self.respond(400, {"error": "Invalid request"})
                return
            try:
                result = encode_texts([q], model)[0]
                response = {"embedding": result["embedding"], "model": MODEL_NAME, "revision": MODEL_REVISION}
            except (ValueError, UnicodeError):
                self.respond(422, {"error": "Embedding input refused"})
                return
            except Exception as error:
                print("Embedding failed:", type(error).__name__, file=sys.stderr)
                self.respond(503, {"error": "Embedding unavailable"})
                return
            self.respond(200, response)
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8002)
    args = parser.parse_args()
    # One long-lived CPU model and serial requests; no public listener.
    with HTTPServer(("127.0.0.1", args.port), make_handler(load_model())) as server:
        print(f"Local embedding service ready on 127.0.0.1:{args.port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
