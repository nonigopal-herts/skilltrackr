"""Pure metrics and orchestration tests; actual REST calls run separately."""
import copy
import unittest

from evaluation.retrieval_metrics import CUTOFFS, MODES, score_ranking, summarize_mode
from evaluation.run_retrieval import LIMIT, benchmark, validate_ranking
from evaluation.tests.test_dataset import seed_snapshot
from evaluation.validate_dataset import DEFAULT_DATASET, read_json


class RetrievalTests(unittest.TestCase):
    def setUp(self):
        with DEFAULT_DATASET.open(encoding="utf-8") as handle:
            self.dataset = read_json(handle)
        self.snapshot = seed_snapshot()
        self.modules = {row["module_code"]: row for row in self.snapshot["modules"]}

    def response(self, mode, codes, limit=LIMIT):
        items = []
        for index, code in enumerate(codes):
            item = {k: self.modules[code][k] for k in ("module_code", "module_id", "title", "source_system")}
            item[mode + "_score"] = 1 / (index + 1)
            items.append(item)
        return {"mode": mode, "limit": limit, "count": len(items), "items": items}

    def test_metrics_known_rankings(self):
        ranking = ["ST102", "ST101", "ST103", "ST106"]
        labels = ["ST101", "ST106"]
        top3 = score_ranking(ranking, labels, 3)
        self.assertAlmostEqual(top3["precision"], 1 / 3)
        self.assertEqual(top3["recall"], 0.5)
        self.assertEqual(top3["reciprocal_rank"], 0.5)
        self.assertEqual(top3["hit"], 1)
        top5 = score_ranking(ranking, labels, 5)
        self.assertEqual(top5["precision"], 0.4)
        self.assertEqual(top5["recall"], 1)
        self.assertEqual(top5["retrieved"], 4)

    def test_empty_or_missed_positive_and_no_match_metrics(self):
        for ranking in ([], ["ST102"]):
            result = score_ranking(ranking, ["ST101"], 5)
            self.assertEqual([result[k] for k in ("precision", "recall", "reciprocal_rank", "hit")], [0, 0, 0, 0])
        empty = score_ranking([], [], 5)
        nonempty = score_ranking(["ST101"], [], 5)
        for result in (empty, nonempty):
            self.assertTrue(all(result[k] is None for k in ("precision", "recall", "reciprocal_rank", "hit")))
        self.assertEqual(empty["no_match_returned_any"], 0)
        self.assertEqual(nonempty["no_match_returned_any"], 1)

    def test_duplicate_codes_and_invalid_cutoffs(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            score_ranking(["ST101", "ST101"], ["ST101"], 5)
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            score_ranking(["ST101"], ["ST101", "ST101"], 5)
        for k in (0, -1, True, 2.5):
            with self.assertRaises(ValueError):
                score_ranking(["ST101"], ["ST101"], k)

    def test_macro_summary_excludes_no_match_and_uses_fixed_denominator(self):
        cases = []
        for labels, ranked, timing in [
            (["ST101", "ST102"], ["ST101"], 10),
            (["ST103"], ["ST102"], 20),
            ([], ["ST101"], 30),
            ([], [], 40)
        ]:
            cases.append({"relevant_module_codes": labels, "methods": {"keyword": {
                "latency_ms": timing, "metrics": {"5": score_ranking(ranked, labels, 5)}
            }}})
        summary = summarize_mode(cases, "keyword", (5,))
        result = summary["cutoffs"]["5"]
        self.assertEqual(result["positive_cases"], 2)
        self.assertEqual(result["no_match_cases"], 2)
        self.assertEqual(result["precision"], 0.1)
        self.assertEqual(result["recall"], 0.25)
        self.assertEqual(result["mrr"], 0.5)
        self.assertEqual(result["hit_rate"], 0.5)
        self.assertEqual(result["no_match_return_rate"], 0.5)
        self.assertEqual(summary["latency_ms"]["mean"], 25)
        self.assertEqual(summary["latency_ms"]["p95_nearest_rank"], 40)

    def test_all_negative_category_has_undefined_positive_metrics(self):
        summary = summarize_mode([{"relevant_module_codes": [], "methods": {"hybrid": {
            "latency_ms": 1, "metrics": {"5": score_ranking(["ST101"], [], 5)}
        }}}], "hybrid", (5,))
        self.assertIsNone(summary["cutoffs"]["5"]["recall"])
        self.assertEqual(summary["cutoffs"]["5"]["no_match_return_rate"], 1)

    def test_response_scope_mode_counts_order_and_scores_fail_closed(self):
        good = self.response("hybrid", ["ST101", "ST102"])
        self.assertEqual(validate_ranking(good, "hybrid", LIMIT, self.modules), ["ST101", "ST102"])
        malformed = []
        for key, value in [("mode", "semantic"), ("limit", 2), ("count", 1)]:
            malformed.append({**good, key: value})
        for key, value in [("module_id", "wrong"), ("module_code", "other"), ("source_system", "canvas_mock"),
                           ("hybrid_score", None), ("hybrid_score", float("nan"))]:
            bad = copy.deepcopy(good)
            bad["items"][0][key] = value
            malformed.append(bad)
        malformed.append(self.response("hybrid", ["ST101", "ST101"]))
        bad = copy.deepcopy(good)
        bad["items"].reverse()
        malformed.append(bad)
        for data in malformed:
            with self.subTest(data=data):
                with self.assertRaises(ValueError):
                    validate_ranking(data, "hybrid", LIMIT, self.modules)

    def test_benchmark_measures_all_cases_all_modes_and_excludes_warmups(self):
        calls = []
        labels = {c["query"]: c["relevant_module_codes"] for c in self.dataset["retrieval_cases"]}

        def requester(query, mode, limit):
            calls.append((query, mode, limit))
            # Unit-test stub only, intentionally perfect ranking for positives.
            return self.response(mode, labels.get(query, []), limit), 1.0

        report = benchmark(self.dataset, self.snapshot, requester)
        self.assertEqual(len(calls), 75)
        self.assertEqual(report["measured_requests"], 72)
        self.assertEqual(report["warmup_requests"], 3)
        self.assertEqual(len(report["cases"]), 24)
        self.assertEqual([c[1] for c in calls[3:6]], list(MODES))
        self.assertEqual([c[1] for c in calls[6:9]], ["semantic", "hybrid", "keyword"])
        for mode in MODES:
            self.assertEqual(report["summary"][mode]["cutoffs"]["5"]["recall"], 1)
            self.assertEqual(report["summary"][mode]["cutoffs"]["5"]["no_match_return_rate"], 0)
            self.assertEqual(report["summary"][mode]["latency_ms"]["count"], 24)
            self.assertEqual(set(report["summary"][mode]["cutoffs"]), {str(k) for k in CUTOFFS})

    def test_technical_error_aborts_instead_of_becoming_empty_ranking(self):
        def requester(query, mode, limit):
            if query == self.dataset["retrieval_cases"][0]["query"]:
                raise ValueError("Local API HTTP 503")
            return self.response(mode, ["ST106"], limit), 2
        with self.assertRaisesRegex(ValueError, "RET-001 / keyword: Local API HTTP 503"):
            benchmark(self.dataset, self.snapshot, requester)

    def test_changed_corpus_rejected_before_any_api_call(self):
        self.snapshot["modules"][0]["title"] += " Changed"
        def unexpected(*args):
            self.fail("API must not be called against an invalid corpus")
        with self.assertRaisesRegex(ValueError, "metadata differs"):
            benchmark(self.dataset, self.snapshot, unexpected)


if __name__ == "__main__":
    unittest.main()
