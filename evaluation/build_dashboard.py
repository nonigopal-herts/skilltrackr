"""Generate a deterministic public snapshot from the frozen synthetic evaluation reports."""
import argparse
import json
from pathlib import Path
import sys

from .validate_dataset import require, validate_dataset, valid_uuid
from .review_rag import validate_review, summarize_review, sha_file
from .retrieval_metrics import MODES, CUTOFFS, score_ranking, summarize_mode
from .rag_metrics import summarize as summarize_rag

ROOT = Path(__file__).resolve().parent.parent
DATASET = ROOT / "evaluation/datasets/skilltrackr-v1.json"
RETRIEVAL = ROOT / "evaluation/reports/retrieval-v1.json"
RAG = ROOT / "evaluation/reports/rag-v1.json"
QUALITY = ROOT / "evaluation/reports/rag-v1-quality.json"
REVIEW = ROOT / "evaluation/reviews/rag-v1-assisted.json"
OUTPUT = ROOT / "frontend/src/data/evaluationSnapshot.json"
TECHNICAL_OUTPUT = ROOT / "frontend/src/data/evaluationTechnicalSnapshot.json"
V1_INPUTS = dict(dataset=DATASET, retrieval=RETRIEVAL, rag=RAG, quality=QUALITY, review=REVIEW)
V2_INPUTS = {
    "dataset": ROOT / "evaluation/datasets/skilltrackr-technical-v2.json",
    "retrieval": ROOT / "evaluation/reports/retrieval-technical-v2.json",
    "rag": ROOT / "evaluation/reports/rag-technical-v2.json",
    "quality": ROOT / "evaluation/reports/rag-technical-v2-quality.json",
    "review": ROOT / "evaluation/reviews/rag-technical-v2-assisted.json",
}
VERSIONS = {"1.0.0": (V1_INPUTS, OUTPUT), "2.0.0": (V2_INPUTS, TECHNICAL_OUTPUT)}


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def identity(report, kind, dataset, digest):
    require(report["report_kind"] == kind and report["report_version"] == "1.0.0"
            and valid_uuid(report["run_id"]) and report["dataset_id"] == dataset["dataset_id"]
            and report["dataset_version"] == dataset["version"]
            and report["dataset_sha256"] == digest, "Report identity mismatch")


def build_snapshot(dataset, retrieval, rag, quality, review, hashes):
    validate_dataset(dataset)
    require(dataset["version"] in VERSIONS, "Unsupported dashboard dataset version")
    paths, _ = VERSIONS[dataset["version"]]
    identity(retrieval, "retrieval_evaluation", dataset, hashes["dataset"])
    identity(rag, "rag_evaluation", dataset, hashes["dataset"])
    require(retrieval["corpus"]["corpus_sha256"] == rag["corpus"]["corpus_sha256"]
            and all(retrieval["corpus"][key] == rag["corpus"][key] for key in ("modules", "documents", "chunks")),
            "Different retrieval and RAG corpora")
    require(retrieval["settings"]["scope"] == "frozen published synthetic/mock catalogue",
            "Dashboard is exclusively for the synthetic catalogue")
    labels = {case["id"]: case for case in dataset["retrieval_cases"]}
    require(len(retrieval["cases"]) == len(labels), "Incomplete retrieval cases")
    seen = set()
    for case in retrieval["cases"]:
        cid = case["id"]
        require(cid in labels and cid not in seen, "Unknown or duplicate retrieval case")
        seen.add(cid)
        require(all(case[key] == labels[cid][key] for key in ("query", "category", "relevant_module_codes")),
                "Retrieval case label drift")
        require(set(case["methods"]) == set(MODES), "Missing retrieval method")
        for mode in MODES:
            method = case["methods"][mode]
            require(len(method["ranked_module_codes"]) <= retrieval["settings"]["search_limit"], "Ranking exceeds limit")
            require(all(method["metrics"][str(k)] == score_ranking(method["ranked_module_codes"], case["relevant_module_codes"], k)
                        for k in CUTOFFS), "Ranking metrics mismatch")
    require(all(retrieval["summary"][mode] == summarize_mode(retrieval["cases"], mode) for mode in MODES),
            "Retrieval summary mismatch")
    require(retrieval["measured_requests"] == len(labels) * len(MODES), "Wrong measured request count")
    answered = validate_review(review, rag, hashes["rag"], dataset, hashes["dataset"])
    require(rag["summary"] == summarize_rag(rag["cases"]), "RAG summary mismatch")
    for case in rag["cases"]:
        require(all(c["source_system"] == "synthetic" for c in case["citations"]), "Non-synthetic citation")
    expected = summarize_review(review, answered)
    require(quality["report_kind"] == "rag_semantic_quality_review" and quality["report_version"] == "1.0.0"
            and quality["source_run_id"] == rag["run_id"] and quality["source_report_sha256"] == hashes["rag"]
            and quality["dataset_sha256"] == hashes["dataset"] and quality["corpus_sha256"] == rag["corpus"]["corpus_sha256"]
            and quality["review_input_sha256"] == hashes["review"], "Quality report identity mismatch")
    require(quality["review_status"] == "ai_assisted_preliminary" and quality["human_review_confirmed"] is False
            and quality["independent_academic_review"] is False, "Only the explicitly preliminary review is supported")
    require(quality["summary"] == {k: v for k, v in expected.items() if k != "cases"}
            and quality["cases"] == expected["cases"], "Quality review summary or case mismatch")
    provenance = {
        "dataset_id": dataset["dataset_id"], "dataset_version": dataset["version"],
        "dataset_sha256": hashes["dataset"], "corpus": rag["corpus"],
        "retrieval": {"run_id": retrieval["run_id"], "generated_at_utc": retrieval["generated_at_utc"],
                      "sha256": hashes["retrieval"], "path": paths["retrieval"].relative_to(ROOT).as_posix()},
        "rag": {"run_id": rag["run_id"], "generated_at_utc": rag["generated_at_utc"],
                "sha256": hashes["rag"], "path": paths["rag"].relative_to(ROOT).as_posix()},
        "quality": {"generated_at_utc": quality["generated_at_utc"], "sha256": hashes["quality"],
                    "source_run_id": quality["source_run_id"], "path": paths["quality"].relative_to(ROOT).as_posix(),
                    "review_input_sha256": hashes["review"]},
        "embedding_model": retrieval["embedding_model"],
        "local_model": rag["configured_local_model"],
    }
    rag_keys = ("case_id", "category", "question", "scope_module_code", "expected_status", "observed_status",
                "reference_answer", "rubric", "reason", "latency_ms", "citation_check", "status_match", "claims")
    cite_keys = ("id", "module_code", "document_title", "source_key", "document_revision", "chunk_index", "excerpt")
    return {
        "schema_version": "1.0.0", "provenance": provenance,
        "retrieval": {"summary": retrieval["summary"], "cases": retrieval["cases"],
                      "measured_requests": retrieval["measured_requests"], "warmup_requests": retrieval["warmup_requests"]},
        "rag": {"summary": rag["summary"], "cases": [
            {**{key: c[key] for key in rag_keys},
             "citations": [{key: cite[key] for key in cite_keys} for cite in c["citations"]],
             "model_called": c["diagnostics"]["model_called"] if c["diagnostics"] else None,
             "total_tokens": (c["diagnostics"]["usage"] or {}).get("total_tokens") if c["diagnostics"] else None}
            for c in rag["cases"]]},
        "quality": {key: quality[key] for key in ("review_status", "human_review_confirmed",
                    "independent_academic_review", "review_basis", "summary", "cases")}
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check snapshot matches source, without writing")
    parser.add_argument("--dataset-version", choices=VERSIONS, default="1.0.0",
                        help="Select one frozen report set; v1 remains the CLI default")
    args = parser.parse_args()
    paths, output = VERSIONS[args.dataset_version]
    try:
        hashes = {key: sha_file(path) for key, path in paths.items()}
        snapshot = build_snapshot(**{key: read(path) for key, path in paths.items()}, hashes=hashes)
        require(snapshot["provenance"]["dataset_version"] == args.dataset_version, "Selected dataset version mismatch")
        require(hashes == {key: sha_file(path) for key, path in paths.items()}, "Source changed during export")
        content = json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"), sort_keys=True, allow_nan=False) + "\n"
        if args.check:
            require(output.read_text(encoding="utf-8") == content, "Dashboard snapshot is stale; regenerate explicitly")
        else:
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_text(content, encoding="utf-8")
        print("Actual evaluation snapshot: 24 retrieval / 8 RAG cases; report identities and metrics verified"
              if len(snapshot["retrieval"]["cases"]) == 24 and len(snapshot["rag"]["cases"]) == 8
              else "Actual evaluation snapshot: report identities and metrics verified")
        print("Dashboard v" + args.dataset_version + " snapshot " + ("matches real reports" if args.check else "generated"))
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"Dashboard export refused: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
