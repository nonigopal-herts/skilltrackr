"""Exercise the real REST endpoint against the local model and database."""
import json
import sys
import uuid
from urllib.error import HTTPError
from urllib.request import Request, urlopen

URL = "http://127.0.0.1:4000/api/rag/ask"
QUESTION = "How can I find relevant passages and ground answers in cited evidence?"
OUT_OF_DOMAIN = "What is the orbital period of Neptune around the Sun?"


def post(body):
    request = Request(URL, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    try:
        response = urlopen(request, timeout=220)
    except HTTPError as exc:
        response = exc
    with response:
        assert response.headers.get("Cache-Control") == "no-store"
        return response.status, json.load(response)


def check_abstention(body, reason):
    status, data = post(body)
    assert status == 200, (status, data)
    assert data["status"] == "insufficient_evidence" and data["reason"] == reason, data
    assert data["claims"] == data["citations"] == []
    assert data["diagnostics"]["model_called"] is False
    assert data["diagnostics"]["model"] is None
    assert data["diagnostics"]["generation_ms"] is None


def main():
    if sys.argv[1:] == ["--model-offline"]:
        status, data = post({"question": QUESTION})
        assert status == 503 and data["error"]["code"] == "LOCAL_MODEL_UNAVAILABLE", (status, data)
        check_abstention({"question": OUT_OF_DOMAIN}, "no_relevant_context")
        print("Model offline: explicit 503, evidence-only abstention still available: PASS")
        return
    status, data = post({"question": ""})
    assert status == 400 and data["error"]["code"] == "INVALID_RAG_REQUEST", (status, data)
    print("Request validation: PASS")
    check_abstention({"question": OUT_OF_DOMAIN}, "no_relevant_context")
    check_abstention({"question": QUESTION, "moduleId": "00000000-0000-0000-0000-000000000000"}, "no_candidates")
    print("Out-of-domain and empty module scope abstain before generation: PASS")

    status, data = post({"question": QUESTION})
    assert status == 200 and data["status"] == "answered", (status, data)
    uuid.UUID(data["request_id"])
    assert data["human_review_required"] is True
    assert data["validation"] == "citation_identity_and_quote_only"
    assert "raw" not in data and "messages" not in data
    citations = {e["id"]: e for e in data["citations"]}
    assert 1 <= len(data["claims"]) <= 3
    assert any(e["module_code"] == "ST106" for e in citations.values()), data
    for claim in data["claims"]:
        evidence = citations[claim["citation_id"]]
        assert " ".join(claim["quote"].split()) in " ".join(evidence["excerpt"].split())
        assert evidence["source_system"] in ("synthetic", "canvas_mock")
        uuid.UUID(evidence["document_id"])
        uuid.UUID(evidence["chunk_id"])
        assert evidence["document_revision"] >= 1
        print(f"Validated claim ({evidence['module_code']} / {evidence['id']}): {claim['text']}")
    diagnostic = data["diagnostics"]
    assert diagnostic["model_called"] is True
    assert diagnostic["model"] == "skilltrackr-qwen25-1.5b-q4km"
    assert 1 <= diagnostic["selected_count"] <= 4
    assert diagnostic["selected_count"] <= diagnostic["candidate_count"] <= 6
    assert diagnostic["generation_ms"] >= 0
    assert diagnostic["total_ms"] >= diagnostic["retrieval_ms"]
    assert diagnostic["usage"]["total_tokens"] > 0
    print(f"Real answer, citation identity, token usage and timings: PASS ({diagnostic['total_ms']} ms, human review required)")


if __name__ == "__main__":
    main()
