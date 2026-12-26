"""Independent structural citation checks and behavioural RAG evaluation."""
import math
import re
from collections import Counter
from statistics import fmean

from .validate_dataset import canonical_hash, count, exact_keys, hash_text, require, text, valid_uuid

MODEL_ALIAS = "skilltrackr-qwen25-1.5b-q4km"
ABSTENTIONS = {"no_candidates", "no_relevant_context", "model_abstained"}
REJECTED_CODES = {"INVALID_EVIDENCE", "INVALID_MODEL_RESPONSE", "INVALID_MODEL_OUTPUT"}
KNOWN_ERROR_CODES = REJECTED_CODES | {
    "RAG_BUSY", "RAG_FAILED", "INVALID_RAG_REQUEST", "EMBEDDING_UNAVAILABLE",
    "EMBEDDING_INPUT_INVALID", "LOCAL_MODEL_UNAVAILABLE", "LOCAL_MODEL_TIMEOUT",
    "INVALID_MODEL_CONTEXT", "NETWORK_ERROR", "INVALID_HTTP_JSON"
}


def normalize(value):
    return " ".join(value.split())


def verify_chunk_snapshot(snapshot, chunks):
    """Match actual DB chunk UUIDs and exact excerpts to the pinned current documents."""
    require(isinstance(chunks, list), "Invalid chunk snapshot")
    documents = {row["document_id"]: row for row in snapshot["documents"]}
    indices = {doc_id: set() for doc_id in documents}
    by_id = {}
    manifest = []
    for row in chunks:
        exact_keys(row, ["document_id", "chunk_id", "chunk_index", "excerpt"], "Chunk snapshot row")
        doc_id, chunk_id, index, excerpt = (row[k] for k in ("document_id", "chunk_id", "chunk_index", "excerpt"))
        require(valid_uuid(doc_id) and doc_id in documents and valid_uuid(chunk_id) and chunk_id not in by_id
                and count(index) and index not in indices[doc_id] and text(excerpt),
                "Invalid or duplicate chunk identity")
        doc = documents[doc_id]
        require(normalize(excerpt) in normalize(doc["body_text"]), "Chunk does not belong to pinned document text")
        by_id[chunk_id] = row
        indices[doc_id].add(index)
        manifest.append({
            "module_code": doc["module_code"], "source_key": doc["source_key"], "revision": doc["revision"],
            "chunk_index": index, "excerpt_sha256": hash_text(excerpt)
        })
    for doc_id, doc in documents.items():
        require(indices[doc_id] == set(range(doc["chunk_count"])), "Missing or inconsistent current chunk indexes")
    manifest.sort(key=lambda row: (row["module_code"], row["source_key"], row["chunk_index"]))
    return by_id, canonical_hash(manifest)


def verify_diagnostics(value):
    exact_keys(value, ["candidate_count", "selected_count", "retrieval_ms", "model_called", "model",
                       "generation_ms", "usage", "total_ms"], "RAG diagnostics")
    require(all(count(value[k]) for k in ("candidate_count", "selected_count", "retrieval_ms", "total_ms"))
            and value["candidate_count"] <= 6 and value["selected_count"] <= min(4, value["candidate_count"])
            and value["total_ms"] >= value["retrieval_ms"] and type(value["model_called"]) is bool,
            "Invalid response diagnostics")
    if value["model_called"]:
        require(value["selected_count"] > 0 and value["model"] == MODEL_ALIAS and count(value["generation_ms"]),
                "Invalid local model diagnostics")
        if value["usage"] is not None:
            exact_keys(value["usage"], ["prompt_tokens", "completion_tokens", "total_tokens"], "Token usage")
            require(all(count(x) for x in value["usage"].values()), "Invalid token usage")
    else:
        require(value["selected_count"] == 0 and value["model"] is None and value["generation_ms"] is None
                and value["usage"] is None, "Uncalled model has inference diagnostics")
    return value


def verify_success(case, body, snapshot, chunks):
    """Never use unvalidated model payloads as review material."""
    require(isinstance(body, dict) and valid_uuid(body.get("request_id")) and
            isinstance(body.get("claims"), list) and isinstance(body.get("citations"), list), "Malformed success body")
    d = verify_diagnostics(body.get("diagnostics"))
    if body.get("status") == "insufficient_evidence":
        exact_keys(body, ["request_id", "status", "reason", "claims", "citations", "diagnostics"], "Abstention")
        reason = body["reason"]
        require(isinstance(reason, str) and reason in ABSTENTIONS and not body["claims"] and not body["citations"]
                and (reason == "model_abstained") == d["model_called"], "Invalid abstention response")
        return {"observed_status": "insufficient_evidence", "reason": reason, "request_id": body["request_id"],
                "claims": [], "citations": [], "diagnostics": d, "citation_check": None}

    exact_keys(body, ["request_id", "status", "claims", "citations", "diagnostics",
                      "human_review_required", "validation"], "Generated answer")
    require(body["status"] == "answered" and body["human_review_required"] is True and
            body["validation"] == "citation_identity_and_quote_only" and d["model_called"]
            and 1 <= len(body["claims"]) <= 3 and 1 <= len(body["citations"]) <= d["selected_count"],
            "Answer lacks mandatory structural protections")
    documents = {row["document_id"]: row for row in snapshot["documents"]}
    modules = {row["module_id"]: row for row in snapshot["modules"]}
    citations = {}
    used_chunks = set()
    citation_fields = [
        "id", "module_id", "module_code", "module_title", "source_system", "document_id",
        "document_revision", "document_title", "document_sha256", "source_key",
        "chunk_id", "chunk_index", "excerpt"
    ]
    for e in body["citations"]:
        require(isinstance(e, dict) and isinstance(e.get("id"), str) and re.fullmatch(r"E[1-4]", e["id"])
                and e["id"] not in citations and valid_uuid(e.get("document_id")) and valid_uuid(e.get("chunk_id"))
                and valid_uuid(e.get("module_id")), "Invalid citation identifiers")
        doc = documents.get(e["document_id"])
        chunk = chunks.get(e["chunk_id"])
        module = modules.get(e["module_id"])
        require(doc is not None and chunk is not None and module is not None, "Citation identity absent from current DB snapshot")
        require(doc["module_id"] == e["module_id"] and chunk["document_id"] == e["document_id"]
                and e.get("module_code") == doc["module_code"] and e.get("source_system") == doc["source_system"]
                and e.get("module_title") == module["title"] and e.get("source_key") == doc["source_key"]
                and count(e.get("document_revision")) and e["document_revision"] == doc["revision"] and e.get("document_sha256") == doc["content_sha256"]
                and count(e.get("chunk_index")) and e["chunk_index"] == chunk["chunk_index"] and e.get("excerpt") == chunk["excerpt"]
                and text(e.get("document_title")), "Citation document revision, digest, module or excerpt mismatch")
        require(case["scope_module_code"] is None or e["module_code"] == case["scope_module_code"],
                "Citation outside selected module scope")
        require(e["chunk_id"] not in used_chunks, "Duplicate cited chunk")
        used_chunks.add(e["chunk_id"])
        citations[e["id"]] = {k: e[k] for k in citation_fields}
    used = set()
    claims = []
    for claim in body["claims"]:
        exact_keys(claim, ["text", "citation_id", "quote"], "Generated claim")
        require(text(claim["text"]) and len(claim["text"]) <= 350 and text(claim["quote"])
                and isinstance(claim["citation_id"], str) and claim["citation_id"] in citations,
                "Claim has invalid or unknown citation")
        quote = normalize(claim["quote"])
        require(12 <= len(quote) <= 320 and quote in normalize(citations[claim["citation_id"]]["excerpt"]),
                "Quoted words do not occur in actual cited chunk")
        used.add(claim["citation_id"])
        claims.append(dict(claim))
    require(used == set(citations), "Unused citation in answer")
    return {
        "observed_status": "answered", "reason": None, "request_id": body["request_id"],
        "claims": claims, "citations": list(citations.values()), "diagnostics": d,
        "citation_check": True
    }


def source_alignment(case, citations):
    """Document-level alignment with label set; not semantic claim correctness."""
    if case["expected_status"] != "answered" or not citations:
        return None
    expected = {(s["module_code"], s["source_key"]) for s in case["expected_sources"]}
    actual = {(s["module_code"], s["source_key"]) for s in citations}
    matching = len(expected & actual)
    anchors = sum(any(
        (c["module_code"], c["source_key"]) == (label["module_code"], label["source_key"])
        and normalize(label["quote"]) in normalize(c["excerpt"])
        for c in citations
    ) for label in case["expected_sources"])
    return {
        "expected_document_count": len(expected), "cited_document_count": len(actual),
        "matched_document_count": matching, "expected_source_precision": matching / len(actual),
        "expected_source_recall": matching / len(expected),
        "expected_anchor_count": len(case["expected_sources"]), "anchors_in_cited_excerpts": anchors,
        "expected_anchor_coverage": anchors / len(case["expected_sources"])
    }


def assess_case(case, http_status, body, latency_ms, snapshot, chunks):
    require(type(latency_ms) in (int, float) and math.isfinite(latency_ms) and latency_ms >= 0, "Invalid observed timing")
    answered_payload = (http_status == 200 and isinstance(body, dict) and body.get("status") == "answered")
    if http_status == 200:
        try:
            result = verify_success(case, body, snapshot, chunks)
        except (ValueError, TypeError, KeyError) as error:
            # Keep the structural failure, but do not persist the malformed payload.
            result = {"observed_status": "invalid_response", "reason": str(error), "request_id": None,
                      "claims": [], "citations": [], "diagnostics": None, "citation_check": False}
    else:
        error_obj = body.get("error") if isinstance(body, dict) else None
        code = error_obj.get("code") if isinstance(error_obj, dict) else None
        code = code if isinstance(code, str) and code in KNOWN_ERROR_CODES else "UNKNOWN_HTTP_ERROR"
        result = {"observed_status": "validation_rejected" if http_status == 502 and code in REJECTED_CODES else "technical_error",
                  "reason": code, "request_id": None, "claims": [], "citations": [], "diagnostics": None,
                  "citation_check": None}
    answered = result["observed_status"] == "answered"
    return {
        "case_id": case["id"], "category": case["category"], "question": case["question"],
        "scope_module_code": case["scope_module_code"], "expected_status": case["expected_status"],
        "reference_answer": case["reference_answer"], "rubric": case["rubric"],
        "expected_sources": case["expected_sources"], "http_status": http_status,
        "latency_ms": round(latency_ms, 3), "answered_payload": answered_payload,
        **result, "status_match": result["observed_status"] == case["expected_status"],
        "source_alignment": source_alignment(case, result["citations"]) if answered else None,
        "human_review": {
            "status": "pending" if answered else "not_applicable",
            "correctness": None, "groundedness": None, "rubric_results": None, "notes": None
        }
    }


def fraction(numerator, denominator):
    return round(numerator / denominator, 6) if denominator else None


def summarize(cases):
    require(bool(cases), "Cannot summarize an empty run")
    positive = [c for c in cases if c["expected_status"] == "answered"]
    negative = [c for c in cases if c["expected_status"] == "insufficient_evidence"]
    outcomes = Counter(c["observed_status"] for c in cases)
    verified = [c for c in cases if c["citation_check"] is True]
    answered_payloads = sum(c["answered_payload"] for c in cases)
    aligned = [c["source_alignment"] for c in positive if c["source_alignment"] is not None]
    matches = sum(c["status_match"] for c in cases)
    answerable_answered = sum(c["observed_status"] == "answered" for c in positive)
    unsupported_abstained = sum(c["observed_status"] == "insufficient_evidence" for c in negative)
    timings = [c["latency_ms"] for c in cases]
    usages = [c["diagnostics"]["usage"]["total_tokens"] for c in cases
              if c["diagnostics"] is not None and c["diagnostics"]["usage"] is not None]
    return {
        "cases": len(cases), "expected_answerable": len(positive), "expected_unsupported": len(negative),
        "observed": {key: outcomes[key] for key in ("answered", "insufficient_evidence", "validation_rejected", "technical_error", "invalid_response")},
        "status_matches": matches, "status_match_rate": fraction(matches, len(cases)),
        "answerable_answered": answerable_answered, "answerable_response_rate": fraction(answerable_answered, len(positive)),
        "unsupported_abstained": unsupported_abstained, "unsupported_abstention_rate": fraction(unsupported_abstained, len(negative)),
        "unexpected_answers": sum(c["observed_status"] == "answered" for c in negative),
        "false_abstentions": sum(c["observed_status"] == "insufficient_evidence" for c in positive),
        "answered_payloads": answered_payloads, "structurally_verified_answers": len(verified),
        "citation_integrity_rate": fraction(len(verified), answered_payloads),
        "answerable_source_alignment_cases": len(aligned),
        "mean_expected_source_precision": round(fmean(a["expected_source_precision"] for a in aligned), 6) if aligned else None,
        "mean_expected_source_recall": round(fmean(a["expected_source_recall"] for a in aligned), 6) if aligned else None,
        "mean_expected_anchor_coverage": round(fmean(a["expected_anchor_coverage"] for a in aligned), 6) if aligned else None,
        "answerable_cases_with_expected_document": sum(a["matched_document_count"] > 0 for a in aligned),
        "mean_latency_ms": round(fmean(timings), 3),
        "measured_token_usage_cases": len(usages), "total_observed_tokens": sum(usages),
        "human_review_pending": sum(c["human_review"]["status"] == "pending" for c in cases),
        "semantic_correctness_rate": None, "semantic_groundedness_rate": None
    }
