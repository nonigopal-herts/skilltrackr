"""Exercise the real local Express API and PostgreSQL catalogue."""
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = "http://127.0.0.1:4000/api/modules"


def request(path="", body=None):
    req = Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                  headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=40) as response:
        assert response.headers.get("Cache-Control") == "no-store"
        return json.load(response)


def expect_error(path, status, body=None):
    try:
        request(path, body)
    except HTTPError as error:
        assert error.code == status, (error.code, status)
        assert json.load(error)["code"]
    else:
        raise AssertionError(f"Expected HTTP {status}")


catalogue = request()
assert catalogue["count"] >= 15
module = next(item for item in catalogue["items"] if item["module_code"] == "ST106")
detail = request("/" + module["module_id"])
assert detail["module_code"] == "ST106" and detail["documents"]
assert all(d["revision"] > 0 and d["body_text"] for d in detail["documents"])
print("Catalogue and module detail: PASS")

for mode in ("keyword", "semantic", "hybrid"):
    result = request("/search", {"query": "semantic search", "limit": 5, "mode": mode})
    assert result["mode"] == mode and 1 <= result["count"] <= 5
    items = result["items"]
    assert len(items) == result["count"] == len({item["module_id"] for item in items})
    assert any(item["module_code"] == "ST106" for item in items)
    assert items[0][mode + "_score"] is not None
    if mode == "hybrid":
        assert items[0]["module_code"] == "ST106" and items[0]["keyword_rank"] == 1
        assert isinstance(items[0]["semantic_rank"], int)
    for item in items:
        if item["chunk_id"]:
            assert item["document_id"] and item["document_revision"] > 0
            assert item["document_title"] and item["excerpt"]
    print(f"{mode}: PASS ({result['count']} results, top {items[0]['module_code']})")

expect_error("/search", 400, {"query": " ", "mode": "keyword"})
expect_error("/search", 400, {"query": "database", "mode": "unsupported"})
expect_error("/search", 400, {"query": "database", "limit": 51})
expect_error("?limit=abc", 400)
expect_error("/not-a-uuid", 400)
expect_error("/00000000-0000-0000-0000-000000000000", 404)
injection = request("/search", {"query": "zzzunique'; DROP TABLE learning_modules; --", "mode": "keyword"})
assert injection["count"] == 0 and request()["count"] == catalogue["count"]
print("Validation, not-found and bound SQL input: PASS")
print("ST-001-08: real API integration checks passed")
