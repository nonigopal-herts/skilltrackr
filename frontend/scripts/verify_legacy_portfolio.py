"""Live same-origin legacy flow; creates and cleans up one synthetic demo account."""
import base64
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
import uuid

import fitz
from docx import Document

BASE = "http://127.0.0.1:5173"
EMAIL = f"legacy-test-{uuid.uuid4().hex}@example.invalid"
PASSWORD = uuid.uuid4().hex
UPLOAD_ROOT = Path(os.environ.get("UPLOAD_DIR", Path.home()/".local/share/skilltrackr/uploads")).resolve()
PIC_ROOT = Path(os.environ.get("PROFILE_PIC_DIR", Path.home()/".local/share/skilltrackr/profile_pics")).resolve()


def request(path, method="GET", data=None, token=None, multipart=None, expected=200, binary=False):
    headers = {}
    if token: headers["Authorization"] = "Bearer " + token
    if multipart:
        field, filename, mime, content = multipart
        boundary = uuid.uuid4().hex
        headers["Content-Type"] = "multipart/form-data; boundary=" + boundary
        data = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field}\"; filename=\"{filename}\"\r\n"
                f"Content-Type: {mime}\r\n\r\n").encode() + content + f"\r\n--{boundary}--\r\n".encode()
    elif data is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    try:
        response = urlopen(Request(BASE + path, data, headers, method=method), timeout=150)
    except HTTPError as exc:
        response = exc
    with response:
        body = response.read()
        assert response.code == expected, f"{method} {path}: HTTP {response.code}, expected {expected}"
        return body if binary else json.loads(body)


def cleanup():
    # Only the uniquely generated fixture account is eligible for deletion.
    sql = """
BEGIN;
SELECT json_build_object(
  'files', COALESCE((SELECT json_agg(r.file_path) FROM resumes r JOIN users u ON u.id=r.user_id WHERE u.email=:'email'), '[]'::json),
  'picture', (SELECT p.picture_url FROM profiles p JOIN users u ON u.id=p.user_id WHERE u.email=:'email'));
DELETE FROM users WHERE email=:'email' AND email LIKE 'legacy-test-%@example.invalid';
COMMIT;
SELECT count(*) FROM users WHERE email=:'email';
"""
    command = ["docker", "compose", "exec", "-T", "db", "sh", "-c",
               'psql -X -qAt -v ON_ERROR_STOP=1 -v "email=$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"', "sh", EMAIL]
    done = subprocess.run(command, input=sql, text=True, capture_output=True, check=True)
    lines = done.stdout.strip().splitlines()
    assert lines[-1] == "0", "Synthetic user cleanup failed"
    assets = json.loads(lines[0])
    for file in assets["files"]:
        p = Path(file).resolve()
        if p.parent == UPLOAD_ROOT and p.name.startswith("resume_"):
            p.unlink(missing_ok=True)
    if assets["picture"]:
        name = Path(urlsplit(assets["picture"]).path).name
        p = (PIC_ROOT / name).resolve()
        if p.parent == PIC_ROOT and p.name.startswith("pic_"):
            p.unlink(missing_ok=True)
    print("Synthetic test account and its uploaded fixtures removed: PASS")


def run():
    request("/api/profile", expected=401)
    a = request("/api/auth/register", "POST", {"email": EMAIL, "password": PASSWORD})
    assert a["token"]
    token = request("/api/auth/login", "POST", {"email": EMAIL, "password": PASSWORD})["token"]
    profile = request("/api/profile", "PUT", {"name": "Synthetic portfolio reviewer", "target_role": "frontend developer",
                      "interests": ["React"], "learning_time_per_week": 6, "budget_pref": "free",
                      "preferred_language": "English"}, token=token)
    assert profile["name"] == "Synthetic portfolio reviewer"
    assert request("/api/profile", token=token)["budget_pref"] == "free"
    pic = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/f1sAAAAASUVORK5CYII=")
    result = request("/api/profile/picture", "POST", token=token, multipart=("picture","demo.png","image/png",pic))
    picture = result["picture_url"]
    assert picture.startswith("/static/profile_pics/")
    assert request(picture, binary=True) == pic
    print("Same-origin register, login, profile save and picture update: PASS")

    with tempfile.TemporaryDirectory() as temp:
        p = Path(temp)
        with fitz.open() as doc:
            page = doc.new_page()
            page.insert_text((50, 50), "React JavaScript Python PostgreSQL")
            doc.save(p / "synthetic.pdf")
        doc = Document(); doc.add_paragraph("React JavaScript Python PostgreSQL"); doc.save(p / "synthetic.docx")
        for name, mime in (("synthetic.pdf","application/pdf"),("synthetic.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document")):
            out = request("/api/resume", "POST", token=token, multipart=("resume",name,mime,(p/name).read_bytes()))
            assert out["resume_id"] and {"React","JavaScript","Python","PostgreSQL"} <= {s["name"] for s in out["extracted_skills"]}
        request("/api/resume", "POST", token=token, multipart=("resume","bad.pdf","application/pdf",b"not a PDF"), expected=422)
        print("Real PDF/DOCX upload, deterministic skill extraction and invalid-document refusal: PASS")
    master = {s["name"]:s["id"] for s in request("/api/skills")}
    selected = [{"skill_id":master[name],"level":"beginner","source":"cv","confidence":0.5} for name in ("React","Python","JavaScript","PostgreSQL")]
    assert request("/api/skills/user","POST",{"skills":selected},token)["ok"]
    directory = request("/api/courseDirectory?" + urlencode({"q":"React","price":"free","sort":"popular","limit":10}))
    assert directory["total"] > 0 and all(c["price"] == "free" for c in directory["items"])
    assert request("/api/courseDirectory?price=paid&sort=price_desc&limit=5")["total"] > 0
    print("Original skills saved, public catalogue search, free/paid and popular sort: PASS")
    rec = request("/api/recommendations?limit=12", token=token)
    assert rec["items"] and all(c["price"]=="free" for c in rec["items"])
    assert not {"react","python","javascript","postgresql"} & set(rec["skill_gaps"])
    ids = [c["id"] for c in rec["items"]]
    assert len(ids) >= 3
    for course_id, action in zip(ids, ("save","hide","completed")):
        assert request("/api/courses/feedback","POST",{"course_id":course_id,"action":action},token)["ok"]
    new = request("/api/recommendations?limit=50",token=token)["items"]
    assert ids[1] not in [c["id"] for c in new] and ids[2] not in [c["id"] for c in new]
    # Check durable save when the same candidate is present in the ranked list.
    saved = next((c for c in new if c["id"]==ids[0]), None)
    if saved: assert saved["is_saved"]
    plan = request("/api/paths","POST",{"target_skills":["react"],"core_skills":["react"],"max_hours":1000,"price_pref":"free"},token)
    assert plan["plan"] and plan["summary"]["coverage_percent"] == 100 and all(s["course"]["price"]=="free" for s in plan["plan"])
    print("Personalized recommendations, skill gaps, save/hide/completed and price-filtered learning path: PASS")


def verify_career_browser():
    # Reuse the existing synthetic account: the same finally block cleans it and
    # all associated uploads. Never use an actual user profile for UI testing.
    with tempfile.TemporaryDirectory() as temp:
        cv = Path(temp) / "career-style.docx"
        doc = Document()
        doc.add_paragraph("React JavaScript Python PostgreSQL")
        doc.save(cv)
        env = dict(os.environ, ST_CAREER_TEST_EMAIL=EMAIL,
                   ST_CAREER_TEST_PASSWORD=PASSWORD, ST_CAREER_TEST_CV=str(cv))
        subprocess.run(["node", "frontend/tests/careerStyle.browser.cjs"], env=env, check=True)


if __name__ == "__main__":
    try:
        run()
        if "--browser" in sys.argv:
            verify_career_browser()
    finally:
        cleanup()
    print("ST-010-01: real original portfolio API acceptance passed")
