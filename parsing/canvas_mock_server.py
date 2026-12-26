"""Local, read-only Canvas-style mock; not a full Canvas implementation."""
import argparse
import hmac
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
from urllib.parse import parse_qs, urlencode, urlsplit

FIXTURE = Path(__file__).resolve().parent / "fixtures" / "canvas_mock_catalogue.json"
MOCK_TOKEN = "skilltrackr-canvas-mock-demo"  # Public synthetic fixture token, not a real credential.
DEFAULT_PORT = 8021


class CanvasMockHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass  # Never log credentials or request data.

    def respond(self, status, body, links=None):
        payload = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        if links:
            self.send_header("Link", links)
        self.end_headers()
        self.wfile.write(payload)

    def paginated(self, rows, path, query):
        try:
            if set(query) - {"per_page", "page"} or any(len(v) != 1 for v in query.values()):
                raise ValueError
            per_page = int(query.get("per_page", ["2"])[0])
            page = int(query.get("page", ["1"])[0])
            if not 1 <= per_page <= 10 or not 1 <= page <= 100:
                raise ValueError
        except ValueError:
            self.respond(400, {"errors": [{"message": "Invalid mock pagination"}]})
            return
        start = (page - 1) * per_page
        # Absolute loopback links are constructed from the actual bound port,
        # not untrusted Host headers.
        origin = f"http://127.0.0.1:{self.server.server_port}"
        def link(n, rel):
            return f'<{origin}{path}?{urlencode({"per_page": per_page, "page": n})}>; rel="{rel}"'
        links = [link(page, "current")]
        if start + per_page < len(rows):
            links.append(link(page + 1, "next"))
        self.respond(200, rows[start:start + per_page], ", ".join(links))

    def do_GET(self):
        if not hmac.compare_digest(self.headers.get("Authorization", ""), "Bearer " + MOCK_TOKEN):
            self.respond(401, {"errors": [{"message": "Mock bearer token required"}]})
            return
        url = urlsplit(self.path)
        query = parse_qs(url.query, keep_blank_values=True)
        fixture = self.server.fixture
        if url.path == "/api/v1/courses":
            self.paginated(fixture["courses"], url.path, query)
            return
        match = re.fullmatch(r"/api/v1/courses/(\d+)/modules", url.path)
        if match:
            cid = int(match.group(1))
            if any(c["id"] == cid for c in fixture["courses"]):
                self.paginated([m for m in fixture["modules"] if m["course_id"] == cid], url.path, query)
                return
        match = re.fullmatch(r"/api/v1/courses/(\d+)/modules/(\d+)/items", url.path)
        if match:
            cid, mid = map(int, match.groups())
            if any(m["course_id"] == cid and m["id"] == mid for m in fixture["modules"]):
                self.paginated([i for i in fixture["items"] if i["course_id"] == cid and i["module_id"] == mid], url.path, query)
                return
        match = re.fullmatch(r"/api/v1/courses/(\d+)/pages/([a-z0-9-]+)", url.path)
        if match and not query:
            cid, slug = int(match.group(1)), match.group(2)
            for p in fixture["pages"]:
                if p["course_id"] == cid and p["url"] == slug:
                    self.respond(200, p)
                    return
        self.respond(404, {"errors": [{"message": "Mock resource not found"}]})


def make_server(port=DEFAULT_PORT, fixture=None):
    server = ThreadingHTTPServer(("127.0.0.1", port), CanvasMockHandler)
    server.fixture = fixture if fixture is not None else json.loads(FIXTURE.read_text(encoding="utf-8"))
    return server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    with make_server(args.port) as server:
        print(f"Synthetic Canvas mock ready on http://127.0.0.1:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
