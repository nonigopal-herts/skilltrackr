import copy
import unittest
from unittest.mock import patch

from evaluation import build_quote_comparison_dashboard as dashboard
from evaluation.compare_rag_quotes import COMPARISON, read
from evaluation.review_rag import sha_file


class QuoteComparisonDashboardTests(unittest.TestCase):
    def test_snapshot_matches_verified_comparison(self):
        result=dashboard.snapshot()
        self.assertEqual(result,read(dashboard.OUTPUT))
        self.assertEqual(result["comparison_report_sha256"],sha_file(COMPARISON))
        self.assertFalse(result["human_review_confirmed"])
        self.assertFalse(result["independent_academic_review"])
        self.assertEqual(result["before"]["quotation_support"]["supported"],0)
        self.assertEqual(result["after"]["quotation_support"]["supported"],4)
        self.assertEqual(result["after"]["quotation_support"]["partially_supported"],1)
        self.assertEqual(result["changed_quotations"],5)
        self.assertEqual(result["paired_claims_same_text_and_source"],5)

    def test_snapshot_refuses_tampered_saved_comparison(self):
        altered=copy.deepcopy(read(COMPARISON))
        altered["after"]["quotation_support"]["supported"]=5
        with patch.object(dashboard,"read",return_value=altered):
            with self.assertRaises(ValueError):
                dashboard.snapshot()

if __name__=="__main__":
    unittest.main()
