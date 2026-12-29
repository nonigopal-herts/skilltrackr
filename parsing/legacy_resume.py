"""Local résumé parsing for the integrated launcher (no second NLP model)."""
import csv
from pathlib import Path
import re
import zipfile

MAX_BYTES = 10 * 1024 * 1024
MAX_TEXT = 250_000
MAX_DOCX_EXPANDED = 40 * 1024 * 1024


def load_skill_patterns(path=Path(__file__).with_name("skills.csv")):
    patterns = []
    with path.open(encoding="utf-8", newline="") as source:
        for row in csv.DictReader(source):
            name = row["name"].strip()
            aliases = {name, *(x.strip() for x in (row.get("synonyms") or "").split("|"))}
            terms = sorted(filter(None, aliases), key=lambda x: (-len(x), x))
            # Avoid matching short aliases inside names like JavaScript or Node.js.
            regex = [r"\s+".join(re.escape(part) for part in term.split()) for term in terms]
            patterns.append((name, re.compile(r"(?<![\w.])(?:" + "|".join(regex) + r")(?!\w)(?!\.\w)", re.IGNORECASE)))
    return patterns


def extract_skills(text, patterns):
    hits = []
    for name, pattern in patterns:
        surfaces = sorted({match.group(0) for match in pattern.finditer(text)})
        if surfaces:
            hits.append({"name": name, "surfaces": surfaces, "confidence": min(1.0, len(surfaces) / 2.0)})
    return sorted(hits, key=lambda item: (-item["confidence"], item["name"].lower()))


def resolve_upload(root, file_path):
    if not isinstance(file_path, str) or not file_path or "\x00" in file_path:
        raise ValueError("Invalid upload reference")
    root = Path(root).resolve()
    path = Path(file_path)
    if not path.is_absolute():
        raise ValueError("Invalid upload reference")
    path = path.resolve(strict=True)
    if path.parent != root or not path.is_file() or path.suffix.lower() not in (".pdf", ".docx"):
        raise ValueError("Invalid upload reference")
    if not 1 <= path.stat().st_size <= MAX_BYTES:
        raise ValueError("Unsupported document size")
    return path


def read_text(path):
    if path.suffix.lower() == ".pdf":
        import fitz
        with fitz.open(path) as document:
            if document.needs_pass or len(document) > 100:
                raise ValueError("Password protected or too many pages")
            parts = []
            length = 0
            for page in document:
                content = page.get_text()
                length += len(content)
                if length > MAX_TEXT:
                    raise ValueError("Document text too long")
                parts.append(content)
        text = "\n".join(parts)
    else:
        from docx import Document
        with zipfile.ZipFile(path) as archive:
            if len(archive.infolist()) > 5000 or sum(item.file_size for item in archive.infolist()) > MAX_DOCX_EXPANDED:
                raise ValueError("DOCX expanded size too large")
        document = Document(path)
        text = "\n".join([p.text for p in document.paragraphs] +
                         [p.text for table in document.tables for row in table.rows
                          for cell in row.cells for p in cell.paragraphs])
    if len(text) > MAX_TEXT or not text.strip():
        raise ValueError("No supported text or document text too long")
    return text


def parse_resume(root, file_path, patterns):
    text = read_text(resolve_upload(root, file_path))
    return {"skills": extract_skills(text, patterns), "text_excerpt": text[:2000],
            "stats": {"chars": len(text)}}
