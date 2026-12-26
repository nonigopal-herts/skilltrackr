"""Pure, binary-relevance metrics. No-match cases are reported separately."""
import math
from statistics import fmean, median

CUTOFFS = (1, 3, 5, 10)
MODES = ("keyword", "semantic", "hybrid")


def round_metric(value):
    return round(value, 6)


def score_ranking(ranked_codes, relevant_codes, k):
    if type(k) is not int or k < 1:
        raise ValueError("Cutoff must be a positive integer")
    for values in (ranked_codes, relevant_codes):
        if not isinstance(values, list) or any(not isinstance(x, str) or not x for x in values):
            raise ValueError("Expected lists of module codes")
        if len(values) != len(set(values)):
            raise ValueError("Duplicate module code in ranking or labels")
    retrieved = ranked_codes[:k]
    relevant = set(relevant_codes)
    matched = [rank for rank, code in enumerate(retrieved, 1) if code in relevant]
    positive = bool(relevant)
    return {
        "retrieved": len(retrieved),
        "relevant_found": len(matched),
        "precision": len(matched) / k if positive else None,
        "recall": len(matched) / len(relevant) if positive else None,
        "reciprocal_rank": (1 / matched[0] if matched else 0) if positive else None,
        "hit": int(bool(matched)) if positive else None,
        "no_match_returned_any": int(bool(retrieved)) if not positive else None
    }


def mean_or_none(values):
    return round_metric(fmean(values)) if values else None


def summarize_mode(cases, mode, cutoffs=CUTOFFS):
    if mode not in MODES or not cases:
        raise ValueError("Unsupported mode or empty cases")
    positive = [c for c in cases if c["relevant_module_codes"]]
    negative = [c for c in cases if not c["relevant_module_codes"]]
    output = {}
    for k in cutoffs:
        key = str(k)
        positive_scores = [c["methods"][mode]["metrics"][key] for c in positive]
        negative_scores = [c["methods"][mode]["metrics"][key] for c in negative]
        output[key] = {
            "positive_cases": len(positive),
            "no_match_cases": len(negative),
            "precision": mean_or_none([s["precision"] for s in positive_scores]),
            "recall": mean_or_none([s["recall"] for s in positive_scores]),
            "mrr": mean_or_none([s["reciprocal_rank"] for s in positive_scores]),
            "hit_rate": mean_or_none([s["hit"] for s in positive_scores]),
            "no_match_return_rate": mean_or_none([s["no_match_returned_any"] for s in negative_scores]),
            "mean_no_match_results": mean_or_none([s["retrieved"] for s in negative_scores])
        }
    timings = sorted(c["methods"][mode]["latency_ms"] for c in cases)
    if any(not isinstance(x, (int, float)) or isinstance(x, bool) or not math.isfinite(x) or x < 0 for x in timings):
        raise ValueError("Invalid timing")
    return {
        "cutoffs": output,
        "latency_ms": {
            "count": len(timings),
            "mean": round(fmean(timings), 3),
            "median": round(median(timings), 3),
            "p95_nearest_rank": round(timings[math.ceil(0.95 * len(timings)) - 1], 3)
        }
    }
