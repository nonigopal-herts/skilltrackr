"""Exercise both frozen snapshot sources and reject cross-version report mixing."""
import copy
import unittest

from evaluation import build_dashboard as dashboard


class TechnicalDashboardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.inputs = {}
        for version, (paths, output) in dashboard.VERSIONS.items():
            cls.inputs[version] = {
                **{key: dashboard.read(path) for key, path in paths.items()},
                "hashes": {key: dashboard.sha_file(path) for key, path in paths.items()},
            }

    def test_actual_snapshots_match_sources_and_paths(self):
        for version, (paths, output) in dashboard.VERSIONS.items():
            with self.subTest(version=version):
                result = dashboard.build_snapshot(**self.inputs[version])
                self.assertEqual(result, dashboard.read(output))
                self.assertEqual(result["provenance"]["dataset_version"], version)
                for key in ("retrieval", "rag", "quality"):
                    self.assertEqual(result["provenance"][key]["path"], paths[key].relative_to(dashboard.ROOT).as_posix())
                    self.assertEqual(result["provenance"][key]["sha256"], self.inputs[version]["hashes"][key])
                self.assertFalse(result["quality"]["human_review_confirmed"])

    def test_v2_real_metrics_and_v1_preserved(self):
        v1 = dashboard.build_snapshot(**self.inputs["1.0.0"])
        v2 = dashboard.build_snapshot(**self.inputs["2.0.0"])
        self.assertEqual(v1["provenance"]["corpus"], v2["provenance"]["corpus"])
        self.assertNotEqual(v1["provenance"]["dataset_sha256"], v2["provenance"]["dataset_sha256"])
        self.assertEqual(v2["retrieval"]["summary"]["hybrid"]["cutoffs"]["5"]["recall"], 1)
        self.assertEqual(v2["rag"]["summary"]["status_matches"], 8)
        self.assertEqual(v2["quality"]["summary"]["rubric_outcomes"]["fully_met"], 4)
        self.assertEqual(v2["quality"]["summary"]["quotation_support"]["supported"], 0)
        self.assertEqual(v1["quality"]["summary"]["quotation_support"]["supported"], 1)
        self.assertIn("SQL", v2["rag"]["cases"][1]["question"])
        self.assertNotEqual(v1["rag"]["cases"][1]["question"], v2["rag"]["cases"][1]["question"])

    def test_mixed_version_input_refused(self):
        for field in ("retrieval", "rag", "quality", "review"):
            with self.subTest(field=field):
                mixed = copy.deepcopy(self.inputs["2.0.0"])
                mixed[field] = self.inputs["1.0.0"][field]
                mixed["hashes"][field] = self.inputs["1.0.0"]["hashes"][field]
                with self.assertRaises(ValueError):
                    dashboard.build_snapshot(**mixed)


if __name__ == "__main__":
    unittest.main()
