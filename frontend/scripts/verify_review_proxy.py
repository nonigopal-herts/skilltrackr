"""Check the real private Codespace Vite proxy without creating user data."""
import json
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from uuid import uuid4

BASE = "http://127.0.0.1:5173"


def get(path, payload=None):
    req = Request(BASE + path, data=json.dumps(payload).encode() if payload else None,
                  headers={"Content-Type": "application/json"} if payload else {})
    try:
        with urlopen(req, timeout=15) as response:
            return response.status, response.headers, response.read()
    except HTTPError as error:
        return error.code, error.headers, error.read()


status, _, content = get("/review")
assert status == 200 and b'id="root"' in content
status, _, content = get("/src/pages/ReviewDashboard.jsx")
assert status == 200 and b"Human Review" in content
print("Vite review route and transformed React module: PASS")
for path in ("/api/review/me", "/api/review/items"):
    status, headers, content = get(path)
    assert status == 401 and headers.get("Cache-Control") == "no-store"
    assert json.loads(content)["error"]["code"] == "REVIEW_AUTH_REQUIRED"
print("Same-origin review proxy and unauthenticated refusal: PASS")
status, _, content = get("/api/auth/login", {"email": f"missing-{uuid4()}@example.invalid", "password": "not-a-real-account"})
assert status == 401 and json.loads(content).get("error")
print("Same-origin existing authentication proxy: PASS")
