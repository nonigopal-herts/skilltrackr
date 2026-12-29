"""Run all labelled RAG cases against the actual local assistant API."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys
from time import perf_counter
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, Request
from uuid import uuid4

from .rag_metrics import MODEL_ALIAS, assess_case, summarize, verify_chunk_snapshot
from .run_retrieval import NoRedirect, model_identity, local_json, sha_file
from .validate_dataset import DEFAULT_DATASET, read_json, require, validate_catalogue, validate_dataset

ROOT = Path(__file__).resolve().parents[1]
RAG_URL = "http://127.0.0.1:4000/api/rag/ask"
MODEL_HEALTH = "http://127.0.0.1:8010/health"
MODEL_CONFIG = {
    "alias": MODEL_ALIAS, "name": "Qwen/Qwen2.5-1.5B-Instruct-GGUF",
    "revision": "dd26da440ef0330c47919d1ecae0966d24022222",
    "gguf_sha256": "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
    "runtime": "llama.cpp b13712", "temperature": 0, "seed": 42, "max_tokens": 400
}


def rag_request(question, module_id):
    opener = build_opener(ProxyHandler({}), NoRedirect())
    request = Request(RAG_URL, data=json.dumps({"question": question, "moduleId": module_id}).encode("utf-8"),
                      headers={"Accept": "application/json", "Content-Type": "application/json"})
    start = perf_counter()
    try:
        response = opener.open(request, timeout=240)
    except HTTPError as error:
        response = error
    except (URLError, TimeoutError, OSError):
        return 0, {"error": {"code": "NETWORK_ERROR"}}, round((perf_counter() - start) * 1000, 3)
    with response:
        status = response.status
        try:
            data = read_json(response)
        except (ValueError, OSError, TimeoutError):
            data = {"error": {"code": "INVALID_HTTP_JSON"}}
    return status, data, round((perf_counter() - start) * 1000, 3)


def evaluate(dataset, snapshot, chunk_rows, requester=rag_request, progress=None):
    corpus = validate_catalogue(dataset, snapshot)
    chunks, chunk_fingerprint = verify_chunk_snapshot(snapshot, chunk_rows)
    modules = {row["module_code"]: row["module_id"] for row in snapshot["modules"]}
    cases = []
    for case in dataset["rag_cases"]:
        module_id = modules[case["scope_module_code"]] if case["scope_module_code"] is not None else None
        http_status, body, elapsed = requester(case["question"], module_id)
        result = assess_case(case, http_status, body, elapsed, snapshot, chunks)
        cases.append(result)
        if progress is not None:
            progress(result)
    return {
        "corpus": {**corpus, "chunk_snapshot_sha256": chunk_fingerprint},
        "cases": cases, "summary": summarize(cases)
    }


def provenance():
    sources = [
        "evaluation/rag_metrics.py", "evaluation/run_rag.py", "evaluation/validate_dataset.py",
        "evaluation/run_retrieval.py", "evaluation/scripts/export_catalogue.sql",
        "evaluation/scripts/export_rag_chunks.sql", "evaluation/scripts/run_rag_evaluation.sh",
        "backend/src/services/ragAssistant.ts", "backend/src/services/ragGrounding.ts",
        "backend/src/services/localRagModel.ts", "backend/src/services/ragQuoteSelection.ts",
        "backend/src/services/ragSafety.ts", "backend/src/routes/ragAssistant.ts",
        "backend/src/services/moduleExplorer.ts", "backend/src/sql/migrations/005_rag_evidence_search.sql",
        "parsing/module_embeddings.py", "parsing/module_embedding_server.py", "ops/scripts/run_local_llm.sh"
    ]
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    return {"git_head_at_run": head,
            "source_sha256": {name: sha_file(ROOT / name) for name in sources},
            "note": "HEAD may be the parent during pre-commit verification; source hashes identify the measured code."}


def progress(case):
    print(f"{case['case_id']}: expected={case['expected_status']} observed={case['observed_status']} "
          f"HTTP={case['http_status']} ({case['latency_ms']:.0f} ms)"
          + (f" reason={case['reason']}" if case["reason"] else ""), flush=True)


def print_summary(summary):
    print("\nActual RAG evaluation — behaviour and independent citation checks")
    print(f"Status matches: {summary['status_matches']}/{summary['cases']} (not factual accuracy)")
    print(f"Answerable cases answered: {summary['answerable_answered']}/{summary['expected_answerable']}")
    print(f"Unsupported cases abstained: {summary['unsupported_abstained']}/{summary['expected_unsupported']}")
    print(f"Unexpected answers: {summary['unexpected_answers']}; false abstentions: {summary['false_abstentions']}")
    print(f"Validation rejected: {summary['observed']['validation_rejected']}; "
          f"technical errors: {summary['observed']['technical_error']}; invalid responses: {summary['observed']['invalid_response']}")
    print(f"Independent citation checks: {summary['structurally_verified_answers']}/{summary['answered_payloads']} answered payloads")
    print(f"Answerable cases citing expected document: {summary['answerable_cases_with_expected_document']}/{summary['expected_answerable']}")
    print(f"Actual token usage: {summary['total_observed_tokens']} tokens across {summary['measured_token_usage_cases']} responses with usage; "
          f"mean latency {summary['mean_latency_ms']:.0f} ms")
    print(f"Human review pending: {summary['human_review_pending']} answers; semantic correctness and groundedness not scored")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--chunks", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        require(not args.output.exists(), "Report exists; choose a new destination")
        dataset_digest = sha_file(args.dataset)
        with args.dataset.open(encoding="utf-8") as handle:
            dataset = validate_dataset(read_json(handle))
        with args.snapshot.open(encoding="utf-8") as handle:
            snapshot = read_json(handle)
        with args.chunks.open(encoding="utf-8") as handle:
            chunk_rows = read_json(handle)
        embed_model = model_identity()
        health, _ = local_json(MODEL_HEALTH)
        require(isinstance(health, dict) and health.get("status") == "ok", "Local LLM is not ready")
        recorded_sources = provenance()
        results = evaluate(dataset, snapshot, chunk_rows, progress=progress)
        require(sha_file(args.dataset) == dataset_digest, "Dataset changed during the run")
        require(provenance() == recorded_sources, "Source files or Git HEAD changed during the run")
        report = {
            "report_kind": "rag_evaluation", "report_version": "1.0.0", "run_id": str(uuid4()),
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "dataset_id": dataset["dataset_id"], "dataset_version": dataset["version"],
            "dataset_sha256": dataset_digest, "embedding_model": embed_model,
            "configured_local_model": MODEL_CONFIG, "provenance": recorded_sources,
            "settings": {
                "api": RAG_URL, "candidate_limit": 6, "maximum_context_passages": 4,
                "case_policy": "one sequential real request per case; no retry or tuning",
                "review_policy": "structural checks independent of backend; semantic correctness and groundedness pending human review",
                "status_match_policy": "only matching answered or insufficient_evidence status counts; all errors remain mismatches",
                "source_alignment_policy": "expected document identity and anchor coverage computed only on verified answers to answerable cases",
                "timing": "local HTTP round trip, including embedding and model inference when called"
            },
            **results
        }
        with args.output.open("x", encoding="utf-8") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2, allow_nan=False)
            handle.write("\n")
        print_summary(report["summary"])
        print("Dataset SHA-256: " + report["dataset_sha256"])
        print("Corpus SHA-256: " + report["corpus"]["corpus_sha256"])
        print("Chunk snapshot SHA-256: " + report["corpus"]["chunk_snapshot_sha256"])
    except (ValueError, TypeError, OSError, subprocess.CalledProcessError) as error:
        print(f"RAG evaluation run failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
