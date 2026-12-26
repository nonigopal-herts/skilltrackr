"""Validate frozen evaluation labels and optionally check the live synthetic corpus."""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path
from uuid import UUID

DEFAULT_DATASET = Path(__file__).resolve().parent / "datasets" / "skilltrackr-v1.json"
SOURCES = {"synthetic", "canvas_mock"}
RETRIEVAL_CATEGORIES = {"exact", "paraphrase", "cross_topic", "code", "no_match"}
RAG_CATEGORIES = {"answerable", "scoped_answerable", "unsupported", "scope_mismatch"}
SHA256 = re.compile(r"[0-9a-f]{64}")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(value):
    return isinstance(value, str) and bool(value.strip()) and "\x00" not in value


def count(value):
    return type(value) is int and value >= 0


def hash_text(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def canonical_hash(value):
    return hash_text(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")))


def module_metadata_hash(title, description):
    return canonical_hash([title, description])


def unique_json_keys(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate JSON key: {key}")
        result[key] = value
    return result


def read_json(handle):
    return json.load(handle, object_pairs_hook=unique_json_keys)


def exact_keys(value, keys, label):
    require(isinstance(value, dict) and set(value) == set(keys), f"{label}: unexpected or missing fields")


def valid_question(value):
    return text(value) and value == value.strip() and len(value) <= 300


def valid_sha(value):
    return isinstance(value, str) and bool(SHA256.fullmatch(value))


def valid_uuid(value):
    try:
        return isinstance(value, str) and str(UUID(value)) == value.lower()
    except ValueError:
        return False


def validate_dataset(data):
    exact_keys(data, ["dataset_id", "version", "description", "catalogue_manifest", "retrieval_cases", "rag_cases"], "Dataset")
    require(text(data["dataset_id"]) and text(data["description"]), "Dataset identity/description missing")
    require(isinstance(data["version"], str) and re.fullmatch(r"\d+\.\d+\.\d+", data["version"]), "Invalid dataset version")

    manifest = data["catalogue_manifest"]
    exact_keys(manifest, ["modules", "documents"], "Catalogue manifest")
    require(isinstance(manifest["modules"], list) and manifest["modules"], "No labelled modules")
    require(isinstance(manifest["documents"], list) and manifest["documents"], "No labelled documents")
    modules = {}
    for m in manifest["modules"]:
        exact_keys(m, ["module_code", "source_system", "metadata_sha256"], "Manifest module")
        code = m["module_code"]
        require(text(code) and code not in modules and isinstance(m["source_system"], str) and m["source_system"] in SOURCES and valid_sha(m["metadata_sha256"]),
                "Invalid or duplicate manifest module")
        modules[code] = m
    documents = {}
    for d in manifest["documents"]:
        exact_keys(d, ["module_code", "source_system", "source_key", "revision", "content_sha256"], "Manifest document")
        code, key = d["module_code"], d["source_key"]
        require(text(code) and code in modules and text(key), "Unknown manifest document module or source key")
        require(d["source_system"] == modules[code]["source_system"] and count(d["revision"]) and d["revision"] > 0
                and valid_sha(d["content_sha256"]), "Invalid document revision, scope or digest")
        require((code, key) not in documents, "Duplicate current document identity")
        documents[code, key] = d
    require(set(code for code, _ in documents) == set(modules), "Every module must have current labelled documents")

    ids = set()
    seen_retrieval = set()
    require(isinstance(data["retrieval_cases"], list) and data["retrieval_cases"], "No retrieval cases")
    for c in data["retrieval_cases"]:
        exact_keys(c, ["id", "category", "query", "relevant_module_codes", "label_rationale"], "Retrieval case")
        require(isinstance(c["id"], str) and re.fullmatch(r"RET-\d{3}", c["id"]) and c["id"] not in ids, "Invalid or duplicate retrieval case ID")
        ids.add(c["id"])
        require(isinstance(c["category"], str) and c["category"] in RETRIEVAL_CATEGORIES and valid_question(c["query"]) and text(c["label_rationale"]),
                f"{c['id']}: invalid category, query or label rationale")
        require(c["query"].casefold() not in seen_retrieval, f"{c['id']}: duplicate query")
        seen_retrieval.add(c["query"].casefold())
        labels = c["relevant_module_codes"]
        require(isinstance(labels, list) and all(text(x) and x in modules for x in labels), f"{c['id']}: unknown relevance label")
        require(len(labels) == len(set(labels)), f"{c['id']}: duplicate relevance label")
        require((c["category"] == "no_match") == (not labels), f"{c['id']}: no-match category must have zero relevant modules")
    require(any(c["relevant_module_codes"] for c in data["retrieval_cases"]) and any(not c["relevant_module_codes"] for c in data["retrieval_cases"]),
            "Need positive and no-match retrieval cases")

    seen_rag = set()
    require(isinstance(data["rag_cases"], list) and data["rag_cases"], "No RAG cases")
    for c in data["rag_cases"]:
        exact_keys(c, ["id", "category", "question", "scope_module_code", "expected_status", "reference_answer", "rubric", "expected_sources", "label_rationale"], "RAG case")
        require(isinstance(c["id"], str) and re.fullmatch(r"RAG-\d{3}", c["id"]) and c["id"] not in ids, "Invalid or duplicate RAG case ID")
        ids.add(c["id"])
        scope = c["scope_module_code"]
        require(isinstance(c["category"], str) and c["category"] in RAG_CATEGORIES and valid_question(c["question"]) and text(c["label_rationale"]),
                f"{c['id']}: invalid category, question or rationale")
        require(scope is None or (text(scope) and scope in modules), f"{c['id']}: unknown module scope")
        require((c["category"] in {"scoped_answerable", "scope_mismatch"}) == (scope is not None), f"{c['id']}: scope/category mismatch")
        identity = c["question"].casefold(), scope
        require(identity not in seen_rag, f"{c['id']}: duplicate question and scope")
        seen_rag.add(identity)
        expected = "answered" if c["category"] in {"answerable", "scoped_answerable"} else "insufficient_evidence"
        require(c["expected_status"] == expected, f"{c['id']}: inconsistent expected status")
        require(isinstance(c["rubric"], list) and isinstance(c["expected_sources"], list), f"{c['id']}: invalid rubric or source list")
        if expected == "insufficient_evidence":
            require(c["reference_answer"] is None and not c["rubric"] and not c["expected_sources"], f"{c['id']}: unsupported question has answer labels")
            continue
        require(text(c["reference_answer"]) and bool(c["rubric"]) and all(text(x) for x in c["rubric"])
                and len(set(c["rubric"])) == len(c["rubric"]) and c["expected_sources"], f"{c['id']}: answer rubric or evidence missing")
        labels = set()
        for label in c["expected_sources"]:
            exact_keys(label, ["module_code", "source_key", "quote"], f"{c['id']} evidence")
            code, key, quote = label["module_code"], label["source_key"], label["quote"]
            require(text(code) and text(key) and (code, key) in documents and text(quote)
                    and 12 <= len(quote) <= 320, f"{c['id']}: invalid expected quotation or document")
            require(scope is None or code == scope, f"{c['id']}: evidence outside module scope")
            require((code, key, quote) not in labels, f"{c['id']}: duplicate quotation label")
            labels.add((code, key, quote))
    require(any(c["expected_status"] == "answered" for c in data["rag_cases"]) and
            any(c["expected_status"] == "insufficient_evidence" for c in data["rag_cases"]), "Need answerable and unsupported cases")
    return data


def validate_catalogue(data, snapshot):
    """Compare stable identities and hashes, then check labels against live text."""
    validate_dataset(data)
    exact_keys(snapshot, ["modules", "documents"], "Live catalogue")
    require(isinstance(snapshot["modules"], list) and isinstance(snapshot["documents"], list), "Invalid live catalogue lists")
    live_modules = {}
    module_ids = set()
    for row in snapshot["modules"]:
        exact_keys(row, ["module_code", "source_system", "module_id", "title", "description"], "Live module")
        code = row["module_code"]
        require(text(code) and code not in live_modules and valid_uuid(row["module_id"]) and row["module_id"] not in module_ids
                and isinstance(row["source_system"], str) and row["source_system"] in SOURCES
                and text(row["title"]) and isinstance(row["description"], str), "Invalid or duplicate live module")
        live_modules[code] = row
        module_ids.add(row["module_id"])
    observed_modules = [
        {"module_code": code, "source_system": row["source_system"], "metadata_sha256": module_metadata_hash(row["title"], row["description"])}
        for code, row in live_modules.items()
    ]
    expected = data["catalogue_manifest"]
    key_module = lambda m: m["module_code"]
    require(sorted(observed_modules, key=key_module) == sorted(expected["modules"], key=key_module),
            "Live module inventory/metadata differs from the frozen benchmark corpus")

    live_documents = {}
    document_ids = set()
    observed_documents = []
    chunks = 0
    for row in snapshot["documents"]:
        exact_keys(row, ["module_code", "source_system", "source_key", "revision", "content_sha256", "module_id",
                        "document_id", "body_text", "chunk_count", "embedded_count"], "Live document")
        code, key = row["module_code"], row["source_key"]
        require(text(code) and code in live_modules and text(key) and (code, key) not in live_documents
                and row["module_id"] == live_modules[code]["module_id"] and row["source_system"] == live_modules[code]["source_system"]
                and valid_uuid(row["document_id"]) and row["document_id"] not in document_ids,
                "Invalid live document identity or duplicate")
        require(count(row["revision"]) and row["revision"] > 0 and text(row["body_text"])
                and valid_sha(row["content_sha256"]) and hash_text(row["body_text"]) == row["content_sha256"],
                f"{code}/{key}: invalid document revision/content digest")
        require(count(row["chunk_count"]) and row["chunk_count"] > 0 and count(row["embedded_count"])
                and row["embedded_count"] == row["chunk_count"], f"{code}/{key}: missing chunks or current embeddings")
        chunks += row["chunk_count"]
        observed_documents.append({k: row[k] for k in ("module_code", "source_system", "source_key", "revision", "content_sha256")})
        live_documents[code, key] = row
        document_ids.add(row["document_id"])
    key_doc = lambda d: (d["module_code"], d["source_key"])
    require(sorted(observed_documents, key=key_doc) == sorted(expected["documents"], key=key_doc),
            "Live current-document inventory/versions differ from the frozen benchmark corpus")
    for case in data["rag_cases"]:
        for label in case["expected_sources"]:
            require(label["quote"] in live_documents[label["module_code"], label["source_key"]]["body_text"],
                    f"{case['id']}: expected quotation is not an exact substring of the labelled document")
    return {"modules": len(live_modules), "documents": len(live_documents), "chunks": chunks,
            "corpus_sha256": canonical_hash({"modules": sorted(observed_modules, key=key_module),
                                            "documents": sorted(observed_documents, key=key_doc)})}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--catalogue-stdin", action="store_true", help="validate current catalogue JSON from PostgreSQL stdin")
    args = parser.parse_args()
    try:
        with args.dataset.open(encoding="utf-8") as handle:
            data = validate_dataset(read_json(handle))
        retrieval = data["retrieval_cases"]
        rag = data["rag_cases"]
        positive = sum(bool(c["relevant_module_codes"]) for c in retrieval)
        answerable = sum(c["expected_status"] == "answered" for c in rag)
        print(f"{data['dataset_id']} v{data['version']}: {len(retrieval)} retrieval cases ({positive} positive, {len(retrieval)-positive} no-match), "
              f"{len(rag)} RAG cases ({answerable} answerable, {len(rag)-answerable} unsupported)")
        print("Dataset SHA-256: " + hashlib.sha256(args.dataset.read_bytes()).hexdigest())
        if args.catalogue_stdin:
            observed = validate_catalogue(data, read_json(sys.stdin))
            print(f"Live corpus: {observed['modules']} modules / {observed['documents']} documents / {observed['chunks']} embedded chunks")
            print("Corpus SHA-256: " + observed["corpus_sha256"])
            print("Document revisions, hashes, source scope and exact evidence quotations: PASS")
        else:
            print("Dataset structure and label consistency: PASS (live corpus not checked)")
    except (ValueError, TypeError, OSError) as exc:
        print(f"Evaluation dataset refused: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
