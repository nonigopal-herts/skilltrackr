"""Validate explicit semantic judgments without converting AI review into human approval."""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import hashlib
import json
from pathlib import Path
import sys

from .validate_dataset import DEFAULT_DATASET, exact_keys, read_json, require, text, valid_sha, valid_uuid, validate_dataset

ROOT = Path(__file__).resolve().parent
DEFAULT_REPORT = ROOT / "reports" / "rag-v1.json"
DEFAULT_REVIEW = ROOT / "reviews" / "rag-v1-assisted.json"
CRITERION_DECISIONS = ("met", "not_met", "uncertain")
SUPPORT_DECISIONS = ("supported", "partially_supported", "unsupported", "uncertain")
RELEVANCE_DECISIONS = ("responsive", "related_only", "off_topic", "uncertain")


def sha_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def validate_report(report, dataset, dataset_sha):
    validate_dataset(dataset)
    require(isinstance(report, dict) and report.get("report_kind") == "rag_evaluation"
            and report.get("report_version") == "1.0.0" and valid_uuid(report.get("run_id"))
            and report.get("dataset_version") == dataset["version"] and report.get("dataset_id") == dataset["dataset_id"]
            and report.get("dataset_sha256") == dataset_sha, "Report identity or dataset digest mismatch")
    require(isinstance(report.get("corpus"), dict) and valid_sha(report["corpus"].get("corpus_sha256"))
            and valid_sha(report["corpus"].get("chunk_snapshot_sha256")), "Report corpus fingerprint missing")
    cases = report.get("cases")
    expected = {c["id"]: c for c in dataset["rag_cases"]}
    require(isinstance(cases, list) and len(cases) == len(expected), "Incomplete report case inventory")
    answered = {}
    seen = set()
    for c in cases:
        require(isinstance(c, dict) and isinstance(c.get("case_id"), str) and c["case_id"] in expected
                and c["case_id"] not in seen, "Unknown or duplicate report case")
        seen.add(c["case_id"])
        label = expected[c["case_id"]]
        for key in ("question", "category", "scope_module_code", "expected_status", "reference_answer", "rubric", "expected_sources"):
            require(c.get(key) == label[key], f"{c['case_id']}: report labels drifted from frozen dataset")
        require(c.get("observed_status") in ("answered", "insufficient_evidence", "validation_rejected", "technical_error", "invalid_response"),
                "Invalid report outcome")
        claims, citations = c.get("claims"), c.get("citations")
        require(isinstance(claims, list) and isinstance(citations, list), "Missing report claims/citations")
        if c["observed_status"] != "answered":
            require(not claims and not citations, "Non-answer must not retain claims/citations")
            continue
        require(c.get("citation_check") is True and c.get("http_status") == 200 and 1 <= len(claims) <= 3
                and 1 <= len(citations) <= 4 and isinstance(c.get("human_review"), dict)
                and c["human_review"].get("status") == "pending", "Expected a structurally checked, unreviewed answer")
        citation_ids = set()
        for cite in citations:
            require(isinstance(cite, dict) and isinstance(cite.get("id"), str) and cite["id"] not in citation_ids
                    and text(cite.get("excerpt")) and text(cite.get("document_title")) and text(cite.get("source_key"))
                    and text(cite.get("module_code")), "Malformed reported citation")
            citation_ids.add(cite["id"])
        for claim in claims:
            require(isinstance(claim, dict) and text(claim.get("text")) and text(claim.get("quote"))
                    and isinstance(claim.get("citation_id"), str) and claim["citation_id"] in citation_ids,
                    "Malformed reviewed claim")
        answered[c["case_id"]] = c
    return answered


def validate_review(review, report, report_sha, dataset, dataset_sha):
    answered = validate_report(report, dataset, dataset_sha)
    exact_keys(review, ["schema_version", "origin", "reviewer_label", "reviewed_on", "source_report_sha256",
                        "source_run_id", "dataset_sha256", "cases"], "Review")
    require(review["schema_version"] == "1.0.0" and review["origin"] == "ai_assisted_preliminary"
            and text(review["reviewer_label"]) and review["source_report_sha256"] == report_sha
            and review["source_run_id"] == report["run_id"] and review["dataset_sha256"] == dataset_sha,
            "Review origin, report hash, run ID or dataset hash mismatch")
    try:
        date.fromisoformat(review["reviewed_on"])
    except (ValueError, TypeError):
        raise ValueError("Invalid preliminary review date") from None
    require(isinstance(review["cases"], list) and len(review["cases"]) == len(answered),
            "Review must cover every actual answered case")
    seen = set()
    for row in review["cases"]:
        exact_keys(row, ["case_id", "criterion_reviews", "claim_reviews", "notes"], "Case review")
        cid = row["case_id"]
        require(isinstance(cid, str) and cid in answered and cid not in seen and text(row["notes"]),
                "Unknown, duplicate or incomplete case review")
        seen.add(cid)
        case = answered[cid]
        criteria = row["criterion_reviews"]
        claims = row["claim_reviews"]
        require(isinstance(criteria, list) and len(criteria) == len(case["rubric"])
                and isinstance(claims, list) and len(claims) == len(case["claims"]),
                f"{cid}: review must cover every rubric criterion and claim")
        for idx, item in enumerate(criteria, 1):
            exact_keys(item, ["criterion_index", "decision", "notes"], f"{cid} criterion review")
            require(type(item["criterion_index"]) is int and item["criterion_index"] == idx
                    and item["decision"] in CRITERION_DECISIONS and text(item["notes"]),
                    f"{cid}: inconsistent rubric index, decision or rationale")
        for idx, item in enumerate(claims, 1):
            exact_keys(item, ["claim_index", "excerpt_support", "quotation_support", "relevance", "notes"], f"{cid} claim review")
            require(type(item["claim_index"]) is int and item["claim_index"] == idx
                    and item["excerpt_support"] in SUPPORT_DECISIONS and item["quotation_support"] in SUPPORT_DECISIONS
                    and item["relevance"] in RELEVANCE_DECISIONS and text(item["notes"]),
                    f"{cid}: inconsistent claim index, support decision or rationale")
            if item["quotation_support"] == "supported":
                require(item["excerpt_support"] == "supported", f"{cid}: supported quote conflicts with its enclosing excerpt judgment")
    return answered


def ratio(n, d):
    return round(n / d, 6) if d else None


def summarize_review(review, answered):
    criteria = Counter()
    excerpts = Counter()
    quotes = Counter()
    relevance = Counter()
    rubric_outcomes = Counter()
    rows = []
    for case in review["cases"]:
        cid = case["case_id"]
        rubric = Counter(x["decision"] for x in case["criterion_reviews"])
        n = len(case["criterion_reviews"])
        criteria.update(rubric)
        if not n:
            outcome = "not_applicable"
        elif rubric["uncertain"]:
            outcome = "uncertain"
        elif rubric["met"] == n:
            outcome = "fully_met"
        elif rubric["met"]:
            outcome = "partially_met"
        else:
            outcome = "not_met"
        rubric_outcomes[outcome] += 1
        claims = case["claim_reviews"]
        excerpts.update(c["excerpt_support"] for c in claims)
        quotes.update(c["quotation_support"] for c in claims)
        relevance.update(c["relevance"] for c in claims)
        rows.append({
            "case_id": cid, "rubric_outcome": outcome, "criteria_met": rubric["met"], "criteria_total": n,
            "claim_count": len(claims),
            "fully_excerpt_supported_claims": sum(c["excerpt_support"] == "supported" for c in claims),
            "fully_quotation_supported_claims": sum(c["quotation_support"] == "supported" for c in claims),
            "criterion_reviews": case["criterion_reviews"], "claim_reviews": claims, "notes": case["notes"]
        })
    total_criteria = sum(criteria.values())
    total_claims = sum(excerpts.values())
    applicable = len(answered) - rubric_outcomes["not_applicable"]
    return {
        "reviewed_answer_count": len(answered), "reviewed_claim_count": total_claims, "rubric_criterion_count": total_criteria,
        "criterion_decisions": {key: criteria[key] for key in CRITERION_DECISIONS},
        "rubric_outcomes": {key: rubric_outcomes[key] for key in ("fully_met", "partially_met", "not_met", "uncertain", "not_applicable")},
        "fully_met_rubric_rate": ratio(rubric_outcomes["fully_met"], applicable),
        "criterion_met_rate": ratio(criteria["met"], total_criteria),
        "excerpt_support": {key: excerpts[key] for key in SUPPORT_DECISIONS},
        "quotation_support": {key: quotes[key] for key in SUPPORT_DECISIONS},
        "claim_relevance": {key: relevance[key] for key in RELEVANCE_DECISIONS},
        "fully_excerpt_supported_rate": ratio(excerpts["supported"], total_claims),
        "fully_quotation_supported_rate": ratio(quotes["supported"], total_claims),
        "cases": rows
    }


def show_review(review, answered):
    for row in review["cases"]:
        case = answered[row["case_id"]]
        print("\n" + "=" * 76)
        print(row["case_id"] + ": " + case["question"])
        print("Reference: " + str(case["reference_answer"]))
        for criterion, decision in zip(case["rubric"], row["criterion_reviews"]):
            print(f"Criterion {decision['criterion_index']}: {criterion} [{decision['decision']}]")
            print("  " + decision["notes"])
        citations = {c["id"]: c for c in case["citations"]}
        for claim, decision in zip(case["claims"], row["claim_reviews"]):
            c = citations[claim["citation_id"]]
            print(f"Claim {decision['claim_index']}: {claim['text']}")
            print("  Selected quote: " + claim["quote"])
            print(f"  Actual source ({c['module_code']} / {c['source_key']}): {c['excerpt']}")
            print(f"  Full excerpt: {decision['excerpt_support']}; quote: {decision['quotation_support']}; relevance: {decision['relevance']}")
            print("  " + decision["notes"])
        print("Case note: " + row["notes"])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--review", type=Path, default=DEFAULT_REVIEW)
    parser.add_argument("--output", type=Path, help="exclusive-create separate quality report")
    parser.add_argument("--show", action="store_true", help="display actual answers, citations and proposed review decisions")
    parser.add_argument("--confirm-human", action="store_true", help="explicitly attest personal review of every judgment; interactive only")
    parser.add_argument("--reviewer", help="name of the human reviewer, only with --confirm-human")
    args = parser.parse_args()
    try:
        hashes = {name: sha_file(path) for name, path in [("report", args.report), ("dataset", args.dataset), ("review", args.review)]}
        with args.report.open(encoding="utf-8") as handle:
            report = read_json(handle)
        with args.dataset.open(encoding="utf-8") as handle:
            dataset = read_json(handle)
        with args.review.open(encoding="utf-8") as handle:
            review = read_json(handle)
        answered = validate_review(review, report, hashes["report"], dataset, hashes["dataset"])
        summary = summarize_review(review, answered)
        require(not args.reviewer or args.confirm_human, "Reviewer name requires explicit human confirmation")
        if args.output:
            require(not args.output.exists(), "Output exists; choose a new file")
        confirmed = False
        reviewer = review["reviewer_label"]
        if args.show or args.confirm_human:
            show_review(review, answered)
        if args.confirm_human:
            require(bool(args.output) and text(args.reviewer) and sys.stdin.isatty(),
                    "Human confirmation requires a new output file, reviewer name and interactive terminal")
            print("\nOnly confirm if you have personally assessed every answer, rubric and claim against its source.")
            phrase = input("Type I REVIEWED EVERY CLAIM AND RUBRIC to attest: ")
            require(phrase == "I REVIEWED EVERY CLAIM AND RUBRIC", "Human review not confirmed")
            confirmed = True
            reviewer = args.reviewer.strip()
        for name, path in [("report", args.report), ("dataset", args.dataset), ("review", args.review)]:
            require(sha_file(path) == hashes[name], f"{name} changed during review")
        out = {
            "report_kind": "rag_semantic_quality_review", "report_version": "1.0.0",
            "source_run_id": report["run_id"], "source_report_sha256": hashes["report"],
            "dataset_sha256": hashes["dataset"], "corpus_sha256": report["corpus"]["corpus_sha256"],
            "review_input_sha256": hashes["review"],
            "review_basis": "AI-assisted draft; human may independently revise before explicit attestation",
            "review_status": "human_confirmed" if confirmed else "ai_assisted_preliminary",
            "reviewer_label": reviewer, "human_review_confirmed": confirmed,
            "independent_academic_review": False,
            "generated_at_utc": datetime.now(timezone.utc).isoformat(),
            "summary": {k: v for k, v in summary.items() if k != "cases"},
            "cases": summary["cases"]
        }
        if args.output:
            with args.output.open("x", encoding="utf-8") as handle:
                json.dump(out, handle, ensure_ascii=False, indent=2, allow_nan=False)
                handle.write("\n")
        print("\nSemantic rubric and claim review — " + out["review_status"])
        print(f"Reviewed answers: {summary['reviewed_answer_count']}; claims: {summary['reviewed_claim_count']}")
        print(f"Fully met rubrics: {summary['rubric_outcomes']['fully_met']}/{summary['reviewed_answer_count']}; "
              f"partially met: {summary['rubric_outcomes']['partially_met']}; not met: {summary['rubric_outcomes']['not_met']}; uncertain: {summary['rubric_outcomes']['uncertain']}")
        print(f"Criteria met: {summary['criterion_decisions']['met']}/{summary['rubric_criterion_count']}")
        print(f"Full excerpts support claims: {summary['excerpt_support']['supported']}/{summary['reviewed_claim_count']} "
              f"(partially supported: {summary['excerpt_support']['partially_supported']})")
        print(f"Selected quotations support claims: {summary['quotation_support']['supported']}/{summary['reviewed_claim_count']}")
        print("Human review: " + ("self-attested by " + reviewer if confirmed else "pending — this is an AI-assisted preliminary assessment"))
        if args.output:
            print(f"Separate quality report: {args.output}")
    except (ValueError, TypeError, OSError, EOFError) as err:
        print(f"Review refused: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
