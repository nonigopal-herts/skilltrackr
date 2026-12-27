from copy import deepcopy
import base64
import json
import re
import unittest

from parsing.sync_canvas_mock import fetch_snapshot, validate_snapshot, emit_sync, emit_regression


class CanvasStagingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot=fetch_snapshot()

    def test_verified_live_mock_snapshot(self):
        self.assertEqual(validate_snapshot(self.snapshot)["stats"]["documents_importable"],6)
        self.assertEqual(len(self.snapshot["modules"]),4)

    def test_forged_hash_and_external_path_refused(self):
        for key,value in (("content_sha256","0"*64),("source_path","https://example.invalid/page")):
            bad=deepcopy(self.snapshot)
            bad["modules"][0]["documents"][0][key]=value
            with self.assertRaises(ValueError):
                validate_snapshot(bad)

    def test_duplicates_and_empty_snapshot_refused(self):
        bad=deepcopy(self.snapshot)
        bad["modules"].append(bad["modules"][0])
        with self.assertRaises(ValueError):
            validate_snapshot(bad)
        bad=deepcopy(self.snapshot)
        bad["modules"]=[]
        with self.assertRaises(ValueError):
            validate_snapshot(bad)

    def test_sql_payload(self):
        sql=emit_sync(self.snapshot)
        encoded=re.search(r"decode\('([A-Za-z0-9+/=]+)','base64'\)",sql).group(1)
        self.assertEqual(json.loads(base64.b64decode(encoded)),self.snapshot)
        self.assertNotIn(self.snapshot["modules"][0]["documents"][0]["body_text"],sql)
        self.assertIn("apply_canvas_mock_snapshot",sql)

    def test_rollback_regression_uses_real_snapshot(self):
        sql=emit_regression(self.snapshot)
        self.assertTrue(sql.strip().startswith("BEGIN;"))
        self.assertTrue(sql.strip().endswith("ROLLBACK;"))
        self.assertIn("Revision preservation failed",sql)
        self.assertIn("Synthetic catalogue changed",sql)
