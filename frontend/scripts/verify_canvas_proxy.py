"""Real Vite, Express and PostgreSQL checks; no mocked responses or writes."""
import hashlib
import json
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from uuid import uuid4

BASE="http://127.0.0.1:5173"


def request(path, method="GET"):
    try:
        with urlopen(Request(BASE+path,method=method),timeout=15) as response:
            return response.status,response.headers,response.read()
    except HTTPError as err:
        return err.code,err.headers,err.read()


def api(path,status=200):
    observed,headers,body=request(path)
    assert observed==status,(path,observed)
    assert headers.get("Cache-Control")=="no-store",path
    return json.loads(body)


status,_,body=request("/canvas")
assert status==200 and b'id="root"' in body
status,_,body=request("/src/pages/CanvasDashboard.jsx")
assert status==200 and b"Canvas Integration" in body
print("Vite Canvas route and transformed React module: PASS")
overview=api("/api/canvas/overview")
assert overview["source_system"]=="canvas_mock"
assert overview["publication_policy"]=="unpublished_staging"
assert overview["summary"]==dict(courses=2,staged_modules=4,retired_modules=0,current_documents=6,total_revisions=6),overview["summary"]
assert overview["runs"] and overview["runs"][0]["source_stats"]["http_requests"]==18
assert overview["runs"][0]["source_stats"]["documents_importable"]==6
print("Actual staged inventory and successful sync run history: PASS")
items=api("/api/canvas/modules")["items"]
assert len(items)==4 and all(i["is_present"] and not i["is_published"] for i in items)
matched=api("/api/canvas/modules?"+urlencode({"q":"descriptive statistics","status":"present"}))["items"]
assert [m["module_code"] for m in matched]==["CM-7201"]
assert api("/api/canvas/modules?q=never-seen-fixture-xyz")["items"]==[]
assert api("/api/canvas/modules?status=retired")["items"]==[]
assert api("/api/canvas/modules?status=published",400)["error"]["code"]=="INVALID_CANVAS_FILTER"
print("Bound staging search, page-content match, status and empty states: PASS")
total=0
for item in items:
    detail=api("/api/canvas/modules/"+item["module_id"])
    assert detail["source_external_id"]==item["source_external_id"]
    assert len(detail["documents"])==item["current_document_count"]
    for doc in detail["documents"]:
        assert doc["revision"]==1 and doc["is_current"]
        assert hashlib.sha256(doc["body_text"].encode()).hexdigest()==doc["content_sha256"]
        assert doc["source_path"].startswith("/api/v1/courses/")
        assert not any(marker in doc["body_text"] for marker in ("HIDDEN_","MOCK_SCRIPT_MARKER","MOCK_STYLE_MARKER"))
        total+=1
    assert request("/api/modules/"+item["module_id"])[0]==404
assert total==6
assert api("/api/canvas/modules/"+str(uuid4()),404)["error"]["code"]=="CANVAS_MODULE_NOT_FOUND"
assert api("/api/canvas/modules/bad",400)["error"]["code"]=="INVALID_CANVAS_MODULE_ID"
assert request("/api/canvas/sync",method="POST")[0]==404
status,_,body=request("/api/modules?limit=50")
assert status==200
public=json.loads(body)["items"]
assert len(public)==15 and all(m["source_system"]=="synthetic" for m in public)
print("Document hashes, source identity, read-only API and unchanged public catalogue: PASS")
