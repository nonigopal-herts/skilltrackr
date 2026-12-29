"""Loopback-only local embedding HTTP service for Module Explorer."""
import argparse
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
import sys

from .module_embeddings import MODEL_NAME, MODEL_REVISION, encode_texts, load_model, validate_vector


def make_handler(model, upload_root=None):
    if upload_root is not None:
        from .legacy_resume import load_skill_patterns, parse_resume
        patterns = load_skill_patterns()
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
            if self.path != "/embed" and not (upload_root is not None and self.path == "/parse-resume"):
                self.respond(404, {"error": "Not found"})
                return
            try:
                size = int(self.headers.get("Content-Length", "0"))
                maximum = 128 * 1024 if upload_root is not None else 8192
                if not 1 <= size <= maximum or self.headers.get_content_type() != "application/json":
                    raise ValueError("Invalid body")
                body = json.loads(self.rfile.read(size))
                if not isinstance(body, dict):
                    raise ValueError("Invalid request")
            except (ValueError, UnicodeError, OSError):
                self.respond(400, {"error": "Invalid request"})
                return
            if self.path == "/parse-resume":
                try:
                    if set(body) != {"file_path"}:
                        raise ValueError("Invalid request")
                    result = parse_resume(upload_root, body["file_path"], patterns)
                except ImportError:
                    self.respond(503, {"error": "Document parsing dependencies unavailable"})
                    return
                except Exception:
                    self.respond(422, {"error": "Unable to read supported document text"})
                    return
                self.respond(200, result)
                return
            if upload_root is not None and set(body) == {"texts"}:
                texts = body["texts"]
                if not isinstance(texts, list) or not 1 <= len(texts) <= 16 or any(
                    not isinstance(x, str) or not 1 <= len(x.strip()) <= 4000 or "\x00" in x for x in texts
                ):
                    self.respond(400, {"error": "Invalid embedding batch"})
                    return
                try:
                    # Original course embedding contract uses model truncation.
                    # Educational query token-limit validation below stays unchanged.
                    vectors = model.encode(texts, batch_size=8, normalize_embeddings=True,
                                           show_progress_bar=False, convert_to_numpy=True)
                    vectors = vectors.tolist() if hasattr(vectors, "tolist") else vectors
                    if len(vectors) != len(texts):
                        raise ValueError("Invalid vector count")
                    response = {"vectors": [validate_vector(vector) for vector in vectors]}
                except Exception as error:
                    print("Legacy embedding failed:", type(error).__name__, file=sys.stderr)
                    self.respond(503, {"error": "Embedding unavailable"})
                    return
                self.respond(200, response)
                return
            try:
                q = body.get("query")
                if size > 8192 or not isinstance(q, str) or not 1 <= len(q.strip()) <= 300 or "\x00" in q:
                    raise ValueError("Invalid query")
                q = q.strip()
            except (ValueError, UnicodeError):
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
    parser.add_argument("--legacy", action="store_true", help="Enable original CV and batch embedding routes")
    args = parser.parse_args()
    upload_root = os.environ.get("UPLOAD_DIR") if args.legacy else None
    if args.legacy and not upload_root:
        parser.error("--legacy requires UPLOAD_DIR")
    if args.legacy:
        import fitz, docx  # Fail early if document dependencies are not installed.
    # One long-lived CPU model and serial requests; no public listener.
    with HTTPServer(("127.0.0.1", args.port), make_handler(load_model(), upload_root)) as server:
        print(f"Local embedding service ready on 127.0.0.1:{args.port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
