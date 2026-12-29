import copy
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from evaluation import compare_rag_quotes as comparison
from evaluation.review_rag import sha_file

class QuoteComparisonTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp=tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.quality=Path(tmp.name)/"refined-quality.json"
        subprocess.run([sys.executable,"-B","-m","evaluation.review_rag",
                        "--report",str(comparison.REFINED_REPORT),
                        "--dataset",str(comparison.DATASET),
                        "--review",str(comparison.REFINED_REVIEW),
                        "--output",str(cls.quality)],capture_output=True,text=True,check=True)
        cls.before=comparison.read(comparison.BASE_REPORT)
        cls.after=comparison.read(comparison.REFINED_REPORT)
        cls.bq=comparison.read(comparison.BASE_QUALITY)
        cls.aq=comparison.read(cls.quality)

    def test_actual_paired_run_metrics(self):
        r=comparison.build(self.quality)
        self.assertEqual(r["paired_cases_same_observed_status"],8)
        self.assertEqual(r["paired_claims_same_text_and_source"],5)
        self.assertEqual(r["changed_quotations"],5)
        self.assertEqual(r["before"]["quotation_support"]["supported"],0)
        self.assertEqual(r["after"]["quotation_support"]["supported"],4)
        self.assertEqual(r["after"]["quotation_support"]["partially_supported"],1)
        self.assertEqual(r["fully_supported_quote_delta_percentage_points"],80)
        self.assertEqual(r["before"]["fully_met_rubrics"],r["after"]["fully_met_rubrics"])
        self.assertEqual(r["token_delta"],0)
        self.assertFalse(r["human_review_confirmed"])
        self.assertFalse(r["independent_academic_review"])
        self.assertEqual(r["cases"][0]["after_support"],"partially_supported")
        for row in r["cases"]:
            self.assertIn(row["before_quote"],row["source_excerpt"])
            self.assertIn(row["after_quote"],row["source_excerpt"])
            self.assertNotEqual(row["before_quote"],row["after_quote"])

    def test_changed_claim_or_source_refused(self):
        changed=copy.deepcopy(self.after)
        changed["cases"][0]["claims"][0]["text"]="Different claim"
        with self.assertRaises(ValueError):
            comparison.compare(self.before,changed,self.bq,self.aq)
        changed=copy.deepcopy(self.after)
        changed["cases"][0]["citations"][0]["excerpt"]="Different excerpt"
        with self.assertRaises(ValueError):
            comparison.compare(self.before,changed,self.bq,self.aq)

    def test_different_dataset_model_or_scope_refused(self):
        for key in ("dataset_sha256","configured_local_model","corpus"):
            with self.subTest(key=key):
                changed=copy.deepcopy(self.after)
                changed[key]="Different"
                with self.assertRaises(ValueError):
                    comparison.compare(self.before,changed,self.bq,self.aq)
        changed=copy.deepcopy(self.after)
        changed["cases"][0]["scope_module_code"]="ST999"
        with self.assertRaises(ValueError):
            comparison.compare(self.before,changed,self.bq,self.aq)

    def test_tampered_quality_or_wrong_run_review_refused(self):
        report=self.after
        review=comparison.read(comparison.REFINED_REVIEW)
        dataset=comparison.read(comparison.DATASET)
        hashes={"report":sha_file(comparison.REFINED_REPORT),
                "review":sha_file(comparison.REFINED_REVIEW),"dataset":sha_file(comparison.DATASET)}
        for key,value in [("source_run_id",self.before["run_id"]),("human_review_confirmed",True)]:
            changed=copy.deepcopy(self.aq)
            changed[key]=value
            with self.assertRaises(ValueError):
                comparison.validate_quality(report,review,changed,dataset,hashes)
        changed=copy.deepcopy(self.aq)
        changed["summary"]["quotation_support"]["supported"]=5
        with self.assertRaises(ValueError):
            comparison.validate_quality(report,review,changed,dataset,hashes)

    def test_original_reports_unchanged_and_existing_output_refused(self):
        paths=(comparison.BASE_REPORT,comparison.BASE_REVIEW,comparison.BASE_QUALITY,
               comparison.REFINED_REPORT,comparison.REFINED_REVIEW,comparison.DATASET)
        before=[sha_file(p) for p in paths]
        comparison.build(self.quality)
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/"comparison.json"
            out.write_text("existing")
            result=subprocess.run([sys.executable,"-B","-m","evaluation.compare_rag_quotes",
                                   "--output",str(out)],capture_output=True)
            self.assertNotEqual(result.returncode,0)
            self.assertEqual(out.read_text(),"existing")
        self.assertEqual([sha_file(p) for p in paths],before)

if __name__ == "__main__":
    unittest.main()
