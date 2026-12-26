"""Benchmark the actual local Module Explorer REST API against frozen labels."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
from time import perf_counter
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, HTTPRedirectHandler, ProxyHandler, Request
from uuid import uuid4

from .retrieval_metrics import CUTOFFS, MODES, score_ranking, summarize_mode
from .validate_dataset import DEFAULT_DATASET, read_json, require, validate_catalogue, validate_dataset

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:4000/api/modules/search"
HEALTH = "http://127.0.0.1:8002/health"
MODEL = "sentence-transformers/all-MiniLM-L6-v2"
REVISION = "c9745ed1d9f207416be6d2e6f8de32d1f16199bf"
LIMIT = max(CUTOFFS)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def local_json(url, body=None):
    # Bypass inherited proxies; only the fixed local services are used.
    opener = build_opener(ProxyHandler({}), NoRedirect())
    request = Request(url, data=None if body is None else json.dumps(body).encode("utf-8"),
                      headers={"Accept": "application/json", "Content-Type": "application/json"})
    start = perf_counter()
    try:
        with opener.open(request, timeout=45) as response:
            require(response.status == 200, f"Unexpected HTTP {response.status}")
            data = read_json(response)
    except HTTPError as exc:
        raise ValueError(f"Local API HTTP {exc.code}") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise ValueError("Local service unavailable or timed out") from exc
    return data, round((perf_counter() - start) * 1000, 3)


def search_api(query, mode, limit):
    return local_json(URL, {"query": query, "mode": mode, "limit": limit})


def model_identity():
    data, _ = local_json(HEALTH)
    require(isinstance(data, dict) and data.get("status") == "ok" and
            data.get("model") == MODEL and data.get("revision") == REVISION,
            "Local embedding service does not match the pinned model/revision")
    return {"name": MODEL, "revision": REVISION}


def validate_ranking(response, mode, limit, modules):
    require(isinstance(response, dict) and response.get("mode") == mode and response.get("limit") == limit,
            "Search response mode or result limit mismatch")
    items = response.get("items")
    require(isinstance(items, list) and type(response.get("count")) is int and
            response["count"] == len(items) <= limit, "Invalid response count")
    ranked = []
    previous = None
    for item in items:
        require(isinstance(item, dict) and isinstance(item.get("module_code"), str) and
                item["module_code"] in modules, "Unknown module in ranked response")
        code = item["module_code"]
        expected = modules[code]
        require(item.get("module_id") == expected["module_id"] and item.get("source_system") == expected["source_system"]
                and item.get("title") == expected["title"], "Ranked response violates frozen catalogue identity")
        require(code not in ranked, "Duplicate ranked module")
        value = item.get(mode + "_score")
        require(type(value) in (float, int) and math.isfinite(value), "Missing or invalid ranking score")
        require(previous is None or value <= previous, "Ranked scores are not in descending order")
        previous = value
        ranked.append(code)
    return ranked


def benchmark(dataset, snapshot, requester=search_api):
    corpus = validate_catalogue(dataset, snapshot)
    modules = {row["module_code"]: row for row in snapshot["modules"]}

    # One warm-up per mode, excluded from reported results and latencies.
    for mode in MODES:
        result, _ = requester("semantic search", mode, LIMIT)
        validate_ranking(result, mode, LIMIT, modules)

    cases = []
    for index, c in enumerate(dataset["retrieval_cases"]):
        result = {k: c[k] for k in ("id", "category", "query", "relevant_module_codes")}
        result["methods"] = {}
        # Rotate method order per case to reduce systematic first/last effects.
        order = MODES[index % len(MODES):] + MODES[:index % len(MODES)]
        for mode in order:
            try:
                response, latency = requester(c["query"], mode, LIMIT)
                ranked = validate_ranking(response, mode, LIMIT, modules)
                require(type(latency) in (float, int) and math.isfinite(latency) and latency >= 0,
                        "Invalid response timing")
                result["methods"][mode] = {
                    "ranked_module_codes": ranked,
                    "latency_ms": round(latency, 3),
                    "metrics": {str(k): score_ranking(ranked, c["relevant_module_codes"], k) for k in CUTOFFS}
                }
            except (ValueError, TypeError, OSError) as error:
                # An outage or malformed result is not a valid empty ranking.
                raise ValueError(f"{c['id']} / {mode}: {error}") from error
        cases.append(result)

    categories = sorted({c["category"] for c in cases})
    return {
        "corpus": corpus,
        "cases": cases,
        "summary": {mode: summarize_mode(cases, mode) for mode in MODES},
        "by_category": {category: {
            mode: summarize_mode([c for c in cases if c["category"] == category], mode)
            for mode in MODES
        } for category in categories},
        "measured_requests": len(cases) * len(MODES),
        "warmup_requests": len(MODES)
    }


def sha_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def provenance():
    sources = [
        "evaluation/retrieval_metrics.py", "evaluation/run_retrieval.py",
        "evaluation/validate_dataset.py", "evaluation/scripts/export_catalogue.sql",
        "evaluation/scripts/run_retrieval_evaluation.sh",
        "backend/src/services/moduleExplorer.ts", "backend/src/routes/moduleExplorer.ts",
        "parsing/module_embeddings.py", "parsing/module_embedding_server.py"
    ]
    # Pin the current migration files without relying on filenames beyond their numbers.
    for number in ("002_", "003_", "004_"):
        matches = sorted((ROOT / "backend/src/sql/migrations").glob(number + "*.sql"))
        require(len(matches) == 1, f"Expected one search migration for {number}")
        sources.append(str(matches[0].relative_to(ROOT)))
    head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    return {
        "git_head_at_run": head,
        "source_sha256": {name: sha_file(ROOT / name) for name in sources},
        "note": "HEAD may be the parent during pre-commit verification; source hashes identify the measured implementation."
    }


def print_summary(report):
    print("Real local REST API benchmark — positive-case macro metrics at K=5")
    print("Mode      Precision@5  Recall@5  MRR@5  Hit@5  No-match return@5  Mean ms")
    for mode in MODES:
        s = report["summary"][mode]["cutoffs"]["5"]
        latency = report["summary"][mode]["latency_ms"]["mean"]
        print(f"{mode:<9} {s['precision']:>11.4f} {s['recall']:>9.4f} {s['mrr']:>6.4f} "
              f"{s['hit_rate']:>6.4f} {s['no_match_return_rate']:>18.4f} {latency:>8.2f}")
    print(f"Measured requests: {report['measured_requests']} ({report['warmup_requests']} warm-ups excluded); "
          "no-match cases excluded from positive metrics")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        require(not args.output.exists(), "Report exists; choose a different destination")
        dataset_digest = sha_file(args.dataset)
        with args.dataset.open(encoding="utf-8") as handle:
            dataset = validate_dataset(read_json(handle))
        with args.snapshot.open(encoding="utf-8") as handle:
            snapshot = read_json(handle)
        identity = model_identity()
        recorded_sources = provenance()
        measured = benchmark(dataset, snapshot)
        require(sha_file(args.dataset) == dataset_digest, "Dataset changed during the run")
        require(provenance() == recorded_sources, "Measured source files or Git HEAD changed during the run")
        report = {
            "report_kind": "retrieval_evaluation",
            "report_version": "1.0.0",
            "run_id": str(uuid4()),
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "dataset_id": dataset["dataset_id"],
            "dataset_version": dataset["version"],
            "dataset_sha256": dataset_digest,
            "embedding_model": identity,
            "provenance": recorded_sources,
            "settings": {
                "modes": list(MODES), "cutoffs": list(CUTOFFS), "search_limit": LIMIT,
                "api": URL, "scope": "frozen published synthetic/mock catalogue",
                "averaging": "macro over positive cases; precision denominator is K",
                "no_match_policy": "separate return rates and counts; excluded from positive metrics",
                "timing": "warm sequential local HTTP round trip including embedding for semantic/hybrid"
            },
            **measured
        }
        with args.output.open("x", encoding="utf-8") as handle:
            json.dump(report, handle, ensure_ascii=False, indent=2, allow_nan=False)
            handle.write("\n")
        print_summary(report)
        print("Dataset SHA-256: " + report["dataset_sha256"])
        print("Corpus SHA-256: " + report["corpus"]["corpus_sha256"])
    except (ValueError, TypeError, OSError, subprocess.CalledProcessError) as error:
        print(f"Retrieval evaluation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
