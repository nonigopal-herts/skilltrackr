"""Verify active resource catalogue and preserve historical records, using the live local services."""
import collections
import json
from pathlib import Path
import subprocess
import sys
from urllib.request import urlopen
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = json.loads((ROOT / "backend/seeds/courses_verified_v1.json").read_text())
BASE = "http://127.0.0.1:5173"


def db(sql):
    cmd = ["docker", "compose", "exec", "-T", "db", "sh", "-c",
           'psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"']
    result = subprocess.run(cmd, input=sql, text=True, capture_output=True, check=True, cwd=ROOT)
    return json.loads(result.stdout)


def snapshot():
    # Digests only: do not emit actual user ids or user data to local logs.
    return db("""
SELECT json_build_object(
 'legacy_courses', (SELECT md5(COALESCE(string_agg((to_jsonb(c)-'catalogue_active')::text,',' ORDER BY c.id),'')) FROM courses c WHERE catalogue_origin='legacy'),
 'legacy_vectors', (SELECT md5(COALESCE(string_agg(to_jsonb(e)::text,',' ORDER BY e.course_id),'')) FROM course_embeddings e JOIN courses c ON c.id=e.course_id WHERE c.catalogue_origin='legacy'),
 'actions', (SELECT md5(COALESCE(string_agg(to_jsonb(a)::text,',' ORDER BY a.user_id,a.course_id,a.action),'')) FROM user_course_actions a),
 'verified', (SELECT md5(COALESCE(string_agg(to_jsonb(c)::text,',' ORDER BY c.id),'')) FROM courses c WHERE catalogue_origin='verified'),
 'verified_vectors', (SELECT md5(COALESCE(string_agg(to_jsonb(e)::text,',' ORDER BY e.course_id),'')) FROM course_embeddings e JOIN courses c ON c.id=e.course_id WHERE c.catalogue_origin='verified'),
 'active', (SELECT count(*) FROM courses WHERE catalogue_active),
 'active_verified', (SELECT count(*) FROM courses WHERE catalogue_active AND catalogue_origin='verified'),
 'active_embedded', (SELECT count(*) FROM courses c JOIN course_embeddings e ON e.course_id=c.id WHERE c.catalogue_active),
 'educational', (SELECT md5(COALESCE(string_agg(to_jsonb(m)::text,',' ORDER BY to_jsonb(m)::text),'')) FROM learning_modules m)
);
""")


def request(path, **params):
    with urlopen(BASE + path + ("?" + urlencode(params) if params else ""), timeout=60) as response:
        return json.load(response)


def verify():
    expected = {r["url"]: r for r in MANIFEST["entries"]}
    assert len(expected) == 150
    p1 = request("/api/courseDirectory", limit=100, page=1)
    p2 = request("/api/courseDirectory", limit=100, page=2)
    items = p1["items"] + p2["items"]
    assert p1["total"] == p2["total"] == len(items) == 150
    assert len({c["id"] for c in items}) == 150
    assert {c["url"] for c in items} == set(expected)
    for c in items:
        r = expected[c["url"]]
        assert c["catalogue_origin"] == "verified"
        assert c["catalogue_meta"]["source_url"] == r["source_url"]
        assert c["catalogue_meta"]["source_checked_on"] == MANIFEST["checked_on"]
        assert c["catalogue_meta"]["resource_type"] == r["resource_type"]
        assert c["catalogue_meta"]["duration_minutes"] == r["duration_minutes"]
        assert c["price"] == r["price"] and c["duration_hours"] == r["duration_hours"]
        assert c["skills"] == r["skills"]
        assert c["provider"] == r["provider"] and c["title"] == r["title"]
        assert c["rating"] is None if r["rating"] is None else float(c["rating"]) == r["rating"]
        assert c["num_ratings"] == r["num_ratings"]
    assert {r["id"] for r in request("/api/courses")} == {r["id"] for r in items}
    for provider, count in collections.Counter(r["provider"] for r in expected.values()).items():
        result = request("/api/courseDirectory", provider=provider.lower(), limit=100)
        assert result["total"] == count and all(c["provider"] == provider for c in result["items"])
    for price in ("free", "paid"):
        result = request("/api/courseDirectory", price=price, limit=100)
        assert result["total"] == sum(r["price"] == price for r in expected.values())
        assert all(c["price"] == price for c in result["items"])
    assert any(c["price"] is None for c in items) and any(c["duration_hours"] is None for c in items)
    print("150 exact source records, pagination, seven providers, access filters and unknown metadata: PASS")
    state = snapshot()
    assert state["active"] == state["active_verified"] == state["active_embedded"] == 150
    print("All 150 active resources have vectors; inactive history excluded: PASS")


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "snapshot":
        Path(sys.argv[2]).write_text(json.dumps(snapshot()))
    elif mode == "verify":
        before = json.loads(Path(sys.argv[2]).read_text())
        first = json.loads(Path(sys.argv[3]).read_text())
        after = snapshot()
        for field in ("legacy_courses", "legacy_vectors", "actions", "educational"):
            assert before[field] == first[field] == after[field], f"Unexpected change: {field}"
        assert first == after, "Repeated verified seed changed records or vectors"
        print("Historical courses, vectors, actions and educational modules unchanged; repeated seed idempotent: PASS")
        verify()
        print("ST-010-02: source-checked resource catalogue acceptance passed")
    else:
        raise SystemExit("Expected snapshot or verify")
