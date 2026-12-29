"""Build a read-only UI snapshot from the verified frozen paired comparison."""
import argparse
import json
from pathlib import Path
import sys

from .compare_rag_quotes import COMPARISON, build, read
from .review_rag import sha_file
from .validate_dataset import require

OUTPUT = Path(__file__).resolve().parent.parent / "frontend/src/data/evaluationQuoteComparisonSnapshot.json"

def snapshot():
    digest = sha_file(COMPARISON)
    actual = read(COMPARISON)
    require(actual == build(), "Saved comparison differs from verified source reports")
    require(sha_file(COMPARISON) == digest, "Comparison report changed during export")
    return {**actual, "comparison_report_sha256": digest,
            "comparison_report_path": "evaluation/reports/rag-technical-v2-quote-comparison.json"}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check",action="store_true")
    args=parser.parse_args()
    try:
        content=json.dumps(snapshot(),ensure_ascii=False,separators=(",",":"),sort_keys=True,allow_nan=False)+"\n"
        if args.check:
            require(OUTPUT.read_text(encoding="utf-8")==content,"Quote comparison snapshot is stale")
        else:
            OUTPUT.parent.mkdir(parents=True,exist_ok=True)
            OUTPUT.write_text(content,encoding="utf-8")
        print("Quote comparison dashboard snapshot: verified against both real runs")
    except (ValueError,KeyError,TypeError,OSError,StopIteration) as exc:
        print(f"Quote comparison export refused: {exc}",file=sys.stderr)
        return 1
    return 0

if __name__=="__main__":
    raise SystemExit(main())
