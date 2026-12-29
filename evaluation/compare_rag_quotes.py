"""Compare the frozen technical baseline and same-dataset quotation refinement run."""
import argparse
import json
import sys
from pathlib import Path

from .review_rag import validate_review, summarize_review, sha_file
from .rag_metrics import summarize
from .validate_dataset import require

ROOT = Path(__file__).resolve().parent
DATASET = ROOT / "datasets/skilltrackr-technical-v2.json"
BASE_REPORT = ROOT / "reports/rag-technical-v2.json"
BASE_REVIEW = ROOT / "reviews/rag-technical-v2-assisted.json"
BASE_QUALITY = ROOT / "reports/rag-technical-v2-quality.json"
REFINED_REPORT = ROOT / "reports/rag-technical-v2-quote-refined.json"
REFINED_REVIEW = ROOT / "reviews/rag-technical-v2-quote-refined-assisted.json"
REFINED_QUALITY = ROOT / "reports/rag-technical-v2-quote-refined-quality.json"
COMPARISON = ROOT / "reports/rag-technical-v2-quote-comparison.json"

def read(path):
    return json.loads(path.read_text(encoding="utf-8"))

def validate_quality(report, review, quality, dataset, hashes):
    answered = validate_review(review, report, hashes["report"], dataset, hashes["dataset"])
    expected = summarize_review(review, answered)
    require(quality["report_kind"] == "rag_semantic_quality_review"
            and quality["report_version"] == "1.0.0"
            and quality["source_run_id"] == report["run_id"]
            and quality["source_report_sha256"] == hashes["report"]
            and quality["dataset_sha256"] == hashes["dataset"]
            and quality["corpus_sha256"] == report["corpus"]["corpus_sha256"]
            and quality["review_input_sha256"] == hashes["review"],
            "Quality report is not bound to this run and review")
    require(quality["review_status"] == "ai_assisted_preliminary"
            and quality["human_review_confirmed"] is False
            and quality["independent_academic_review"] is False,
            "Only preliminary AI-assisted judgments are supported")
    require(quality["summary"] == {k:v for k,v in expected.items() if k != "cases"}
            and quality["cases"] == expected["cases"], "Quality summary or case drift")
    require(report["summary"] == summarize(report["cases"]), "RAG summary drift")
    return answered

def compare(base, refined, base_quality, refined_quality):
    require(base["run_id"] != refined["run_id"], "Expected two distinct real runs")
    for field in ("dataset_id","dataset_version","dataset_sha256","corpus",
                  "embedding_model","configured_local_model","settings"):
        require(base[field] == refined[field], f"Run comparison refused: different {field}")
    for path in ("backend/src/services/localRagModel.ts","backend/src/services/ragGrounding.ts",
                 "backend/src/services/moduleExplorer.ts","parsing/module_embeddings.py",
                 "parsing/module_embedding_server.py","ops/scripts/run_local_llm.sh"):
        require(base["provenance"]["source_sha256"][path] ==
                refined["provenance"]["source_sha256"][path], f"Changed generation/retrieval source: {path}")
    require("backend/src/services/ragQuoteSelection.ts" not in base["provenance"]["source_sha256"]
            and "backend/src/services/ragQuoteSelection.ts" in refined["provenance"]["source_sha256"],
            "Refined selector provenance not established")
    old_cases = {c["case_id"]:c for c in base["cases"]}
    new_cases = {c["case_id"]:c for c in refined["cases"]}
    require(set(old_cases) == set(new_cases), "Run case inventory mismatch")
    old_review = {c["case_id"]:c for c in base_quality["cases"]}
    new_review = {c["case_id"]:c for c in refined_quality["cases"]}
    rows = []
    status_matches = 0
    for cid in sorted(old_cases):
        old,new = old_cases[cid],new_cases[cid]
        require(old["question"] == new["question"] and old["expected_status"] == new["expected_status"]
                and old["scope_module_code"] == new["scope_module_code"], f"{cid}: changed question or scope")
        require(old["observed_status"] == new["observed_status"], f"{cid}: changed answer behaviour")
        status_matches += 1
        require(old["citations"] == new["citations"], f"{cid}: changed cited source evidence")
        require(len(old["claims"]) == len(new["claims"]), f"{cid}: changed claim inventory")
        for i,(before,after) in enumerate(zip(old["claims"],new["claims"])):
            require(before["text"] == after["text"] and before["citation_id"] == after["citation_id"],
                    f"{cid}: not a quote-only paired comparison")
            cite = next(c for c in new["citations"] if c["id"] == after["citation_id"])
            require(before["quote"] in " ".join(cite["excerpt"].split())
                    and after["quote"] in " ".join(cite["excerpt"].split()), f"{cid}: non-source quote")
            old_judgment = old_review[cid]["claim_reviews"][i]
            new_judgment = new_review[cid]["claim_reviews"][i]
            rows.append({
                "case_id":cid, "question":new["question"], "claim_index":i+1,
                "claim":after["text"], "citation_id":after["citation_id"],
                "module_code":cite["module_code"], "document_title":cite["document_title"],
                "source_excerpt":cite["excerpt"], "before_quote":before["quote"],
                "after_quote":after["quote"], "quote_changed":before["quote"] != after["quote"],
                "before_support":old_judgment["quotation_support"],
                "after_support":new_judgment["quotation_support"],
                "before_notes":old_judgment["notes"], "after_notes":new_judgment["notes"],
            })
    require(len(rows) == base_quality["summary"]["reviewed_claim_count"] ==
            refined_quality["summary"]["reviewed_claim_count"], "Paired review claim count mismatch")
    def metrics(run, quality):
        s,q = run["summary"],quality["summary"]
        return {"status_matches":s["status_matches"], "case_count":s["cases"],
                "unsupported_abstained":s["unsupported_abstained"],
                "structurally_verified_answers":s["structurally_verified_answers"],
                "total_observed_tokens":s["total_observed_tokens"],
                "mean_latency_ms":s["mean_latency_ms"],
                "fully_met_rubrics":q["rubric_outcomes"]["fully_met"],
                "criteria_met":q["criterion_decisions"]["met"],
                "reviewed_claims":q["reviewed_claim_count"],
                "excerpt_support":q["excerpt_support"],
                "quotation_support":q["quotation_support"],
                "fully_quotation_supported_rate":q["fully_quotation_supported_rate"]}
    before,after = metrics(base,base_quality),metrics(refined,refined_quality)
    return {
        "report_kind":"rag_quote_refinement_comparison","report_version":"1.0.0",
        "dataset_sha256":base["dataset_sha256"],"corpus_sha256":base["corpus"]["corpus_sha256"],
        "chunk_snapshot_sha256":base["corpus"]["chunk_snapshot_sha256"],
        "review_status":"ai_assisted_preliminary","human_review_confirmed":False,
        "independent_academic_review":False,
        "paired_cases_same_observed_status":status_matches,
        "paired_claims_same_text_and_source":len(rows),
        "changed_quotations":sum(r["quote_changed"] for r in rows),
        "before":before,"after":after,
        "fully_supported_quote_delta_percentage_points":round(100*(after["fully_quotation_supported_rate"]-before["fully_quotation_supported_rate"]),3),
        "token_delta":after["total_observed_tokens"]-before["total_observed_tokens"],
        "mean_latency_delta_ms":round(after["mean_latency_ms"]-before["mean_latency_ms"],3),
        "limitations":"Paired development-set run, not an independent or held-out evaluation. Preliminary AI-assisted judgments, human review pending. One latency measurement per question is not a performance benchmark.",
        "cases":rows
    }

def build(refined_quality_path=REFINED_QUALITY):
    paths = {"dataset":DATASET,"base_report":BASE_REPORT,"base_review":BASE_REVIEW,
             "base_quality":BASE_QUALITY,"refined_report":REFINED_REPORT,"refined_review":REFINED_REVIEW,
             "refined_quality":refined_quality_path}
    digests = {key:sha_file(path) for key,path in paths.items()}
    data = {key:read(path) for key,path in paths.items()}
    for prefix in ("base","refined"):
        validate_quality(data[prefix+"_report"],data[prefix+"_review"],data[prefix+"_quality"],
                         data["dataset"],{"dataset":digests["dataset"],"report":digests[prefix+"_report"],
                                           "review":digests[prefix+"_review"]})
    result=compare(data["base_report"],data["refined_report"],data["base_quality"],data["refined_quality"])
    require(digests == {key:sha_file(path) for key,path in paths.items()}, "Comparison inputs changed")
    result["provenance"] = {
        "baseline_run_id":data["base_report"]["run_id"], "refined_run_id":data["refined_report"]["run_id"],
        "baseline_git_head":data["base_report"]["provenance"]["git_head_at_run"],
        "refined_git_head":data["refined_report"]["provenance"]["git_head_at_run"],
        "input_sha256":digests,
    }
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path,default=COMPARISON)
    parser.add_argument("--check",action="store_true",help="Verify an existing comparison without writing")
    args=parser.parse_args()
    try:
        if not args.check:
            require(not args.output.exists(), "Comparison report exists; choose a new output")
        result=build()
        if args.check:
            require(read(args.output) == result, "Existing comparison does not match frozen inputs")
        else:
            with args.output.open("x",encoding="utf-8") as handle:
                json.dump(result,handle,ensure_ascii=False,indent=2,allow_nan=False)
                handle.write("\n")
        b,a=result["before"],result["after"]
        print(f"Same claim text and full cited evidence: {result['paired_claims_same_text_and_source']} paired claims")
        print(f"Changed quotations: {result['changed_quotations']}")
        print(f"Fully supported quotations: {b['quotation_support']['supported']}/{b['reviewed_claims']} -> {a['quotation_support']['supported']}/{a['reviewed_claims']}")
        print(f"Partially supported quotations: {a['quotation_support']['partially_supported']}")
        print(f"Fully met answer rubrics: {b['fully_met_rubrics']} -> {a['fully_met_rubrics']}")
        print(f"Token delta: {result['token_delta']}; mean latency delta: {result['mean_latency_delta_ms']:.1f} ms")
        print("AI-assisted preliminary comparison; independent human review pending")
        print(f"Comparison report: {args.output}")
    except (ValueError,KeyError,TypeError,OSError,StopIteration) as exc:
        print(f"Comparison refused: {exc}",file=sys.stderr)
        return 1
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
