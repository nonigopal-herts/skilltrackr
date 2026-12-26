"""Fetch bounded synthetic Canvas data from the loopback mock, never real Canvas."""
import argparse
from hashlib import sha256
from html.parser import HTMLParser
import json
import re
import sys
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler
from urllib.error import HTTPError, URLError

from .canvas_mock_server import DEFAULT_PORT, MOCK_TOKEN

SOURCE = "canvas_mock"
MAX_PAGES = 20
MAX_RESPONSE = 256_000


class CanvasError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise CanvasError(message)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        raise CanvasError("Mock redirect refused")


class PlainText(HTMLParser):
    hidden_tags = {"script", "style", "template", "iframe", "noscript"}
    block_tags = {"p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "br", "section", "article", "tr"}
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = []

    def handle_starttag(self, tag, attrs):
        if tag in self.hidden_tags:
            self.hidden.append(tag)
        elif not self.hidden and tag in self.block_tags:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if self.hidden:
            if tag == self.hidden[-1]:
                self.hidden.pop()
        elif tag in self.block_tags:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def html_to_text(body):
    require(isinstance(body, str) and len(body) <= 20000, "Invalid mock HTML body")
    parser = PlainText()
    parser.feed(body)
    parser.close()
    lines = [" ".join(line.split()) for line in "".join(parser.parts).splitlines()]
    result = "\n".join(line for line in lines if line)
    require(bool(result) and "\x00" not in result, "Empty or invalid mock page text")
    return result


def unique_ids(rows, field="id"):
    require(all(isinstance(r, dict) and type(r.get(field)) is int and r[field] > 0 for r in rows),
            "Invalid Canvas fixture identifier")
    require(len({r[field] for r in rows}) == len(rows), "Duplicate Canvas fixture identifiers")
    return rows


def bounded_text(value, limit=300):
    require(isinstance(value, str) and 0 < len(value.strip()) <= limit and "\x00" not in value,
            "Invalid Canvas fixture text")
    return value.strip()


def content_digest(modules):
    return sha256(json.dumps(modules, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()


class CanvasClient:
    def __init__(self, base_url, token=MOCK_TOKEN, per_page=2):
        address = urlsplit(base_url)
        require(address.scheme == "http" and address.hostname == "127.0.0.1"
                and address.port is not None and address.username is None and address.password is None
                and address.path in ("", "/") and not address.query and not address.fragment,
                "Only the local loopback Canvas mock is supported")
        require(type(per_page) is int and 1 <= per_page <= 10, "Invalid page size")
        self.base = f"http://127.0.0.1:{address.port}"
        self.token = token
        self.per_page = per_page
        self.requests = 0
        self.opener = build_opener(ProxyHandler({}), NoRedirect())

    def get(self, url, expected_path):
        parsed = urlsplit(url)
        require(parsed.scheme + "://" + parsed.netloc == self.base and not parsed.fragment
                and parsed.path == expected_path and expected_path.startswith("/api/v1/"),
                "Unsafe mock pagination or resource URL refused")
        self.requests += 1
        try:
            req = Request(url, headers={"Authorization": "Bearer " + self.token, "Accept": "application/json"})
            with self.opener.open(req, timeout=6) as response:
                require(response.status == 200, "Unexpected mock response")
                require(response.headers.get_content_type() == "application/json", "Non-JSON mock response")
                body = response.read(MAX_RESPONSE + 1)
                require(len(body) <= MAX_RESPONSE, "Mock response too large")
                return json.loads(body), response.headers.get("Link", "")
        except HTTPError as error:
            raise CanvasError(f"Mock API error HTTP {error.code}") from None
        except (URLError, TimeoutError, OSError, json.JSONDecodeError):
            raise CanvasError("Mock API unavailable or invalid response") from None

    def pages(self, path):
        url = self.base + path + "?" + urlencode({"per_page": self.per_page})
        seen = set()
        rows = []
        while url:
            require(url not in seen and len(seen) < MAX_PAGES, "Mock pagination loop or page limit")
            seen.add(url)
            body, links = self.get(url, path)
            require(isinstance(body, list), "Expected a paginated array")
            rows.extend(body)
            require(len(rows) <= 200, "Mock item limit exceeded")
            candidates = [u for u, rel in re.findall(r'<([^>]+)>\s*;\s*rel="([^"]+)"', links) if rel == "next"]
            require(len(candidates) <= 1, "Ambiguous next-page link")
            if 'rel="next"' in links:
                require(bool(candidates), "Malformed next-page link")
            url = candidates[0] if candidates else None
        return unique_ids(rows)

    def snapshot(self):
        stats = {"courses_seen": 0, "courses_skipped": 0, "modules_seen": 0, "modules_skipped": 0,
                 "unpublished_items_skipped": 0, "non_page_items_skipped": 0, "unpublished_pages_skipped": 0}
        modules = []
        for course in self.pages("/api/v1/courses"):
            stats["courses_seen"] += 1
            if course.get("workflow_state") != "available":
                stats["courses_skipped"] += 1
                continue
            cid = course["id"]
            course_name = bounded_text(course.get("name"))
            for mod in self.pages(f"/api/v1/courses/{cid}/modules"):
                stats["modules_seen"] += 1
                require(mod.get("course_id") == cid, "Mock module course scope mismatch")
                if mod.get("published") is not True or mod.get("workflow_state") != "active":
                    stats["modules_skipped"] += 1
                    continue
                mid = mod["id"]
                title = bounded_text(mod.get("name"))
                documents = []
                for item in self.pages(f"/api/v1/courses/{cid}/modules/{mid}/items"):
                    require(item.get("module_id") == mid and item.get("course_id") == cid, "Module item scope mismatch")
                    if item.get("published") is not True:
                        stats["unpublished_items_skipped"] += 1
                        continue
                    if item.get("type") != "Page":
                        stats["non_page_items_skipped"] += 1
                        continue
                    slug = bounded_text(item.get("page_url"), 120)
                    require(bool(re.fullmatch(r"[a-z0-9-]+", slug)), "Unsupported mock page URL")
                    path = f"/api/v1/courses/{cid}/pages/{slug}"
                    page, _ = self.get(self.base + path, path)
                    require(isinstance(page, dict) and page.get("url") == slug and page.get("course_id") == cid, "Mock page identity mismatch")
                    if page.get("published") is not True:
                        stats["unpublished_pages_skipped"] += 1
                        continue
                    unique_ids([page], "page_id")
                    body = html_to_text(page.get("body"))
                    documents.append({"source_key": f"page:{page['page_id']}",
                        "title": bounded_text(page.get("title")), "body_text": body,
                        "content_sha256": sha256(body.encode()).hexdigest(), "source_path": path})
                require(len({d["source_key"] for d in documents}) == len(documents), "Duplicate page in module")
                modules.append({"source_external_id": f"course:{cid}:module:{mid}", "course_id": cid,
                    "course_name": course_name, "canvas_module_id": mid, "module_code": f"CM-{mid}",
                    "title": title, "documents": sorted(documents, key=lambda d: d["source_key"])})
        modules.sort(key=lambda m: m["source_external_id"])
        require(len({m["module_code"] for m in modules}) == len(modules), "Duplicate module code")
        return {"schema_version": "1.0.0", "source_system": SOURCE, "modules": modules,
                "content_sha256": content_digest(modules),
                "stats": {**stats, "modules_importable": len(modules),
                          "documents_importable": sum(len(m["documents"]) for m in modules),
                          "http_requests": self.requests}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default=f"http://127.0.0.1:{DEFAULT_PORT}")
    args = parser.parse_args()
    try:
        print(json.dumps(CanvasClient(args.base_url).snapshot(), ensure_ascii=False, indent=2))
    except (CanvasError, ValueError) as exc:
        print(f"Canvas mock sync refused: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
