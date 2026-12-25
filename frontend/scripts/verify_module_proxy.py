"""Smoke-test the actual Vite route and same-origin API proxy (not DOM rendering)."""
import json
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

SITE = "http://127.0.0.1:5173"


def get(path):
    with urlopen(SITE + path, timeout=40) as response:
        return response.read().decode("utf-8")


def search(mode):
    req = Request(SITE + "/api/modules/search",
                  data=json.dumps({"query": "semantic search", "mode": mode, "limit": 5}).encode(),
                  headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=40) as response:
        return json.load(response)


if "--model-offline" in sys.argv:
    result = search("keyword")
    assert result["mode"] == "keyword" and result["count"] >= 1
    try:
        search("hybrid")
    except HTTPError as error:
        assert error.code == 503 and json.load(error)["code"] == "EMBEDDING_UNAVAILABLE"
    else:
        raise AssertionError("Hybrid search should fail explicitly without the model")
    print("Model offline: keyword available, hybrid 503 explicit — PASS")
    sys.exit(0)

assert 'id="root"' in get("/modules")
assert "ModuleExplorer" in get("/src/main.jsx")
assert "Module Explorer" in get("/src/pages/ModuleExplorer.jsx")
print("Vite route and transformed React module: PASS")

catalogue = json.loads(get("/api/modules?limit=50"))
assert catalogue["count"] >= 15
module = next(item for item in catalogue["items"] if item["module_code"] == "ST106")
details = json.loads(get("/api/modules/" + module["module_id"]))
assert details["documents"] and details["learning_outcomes"]
print("Same-origin catalogue and source detail: PASS")

for mode in ("keyword", "semantic", "hybrid"):
    data = search(mode)
    assert data["mode"] == mode and 1 <= data["count"] <= 5
    assert any(item["module_code"] == "ST106" for item in data["items"])
    assert data["items"][0][mode + "_score"] is not None
    print(f"Same-origin {mode}: PASS ({data['count']} results)")
