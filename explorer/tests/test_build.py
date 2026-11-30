"""Run with: python -B -m unittest discover -s explorer/tests -p test_build.py

Builder contract and usage: [explorer README](../README.md).
Unique data source: [dataset README](../../data/hongloumeng/README.md).
"""

from collections import Counter
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


EXPLORER = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("explorer_build", EXPLORER / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class BuildTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = builder.load_source()
        cls.temp = tempfile.TemporaryDirectory(prefix=".test-build-", dir=EXPLORER)
        cls.root = Path(cls.temp.name)
        cls.web = cls.root / "web"
        cls.web.mkdir()
        (cls.web / "index.html").write_text("<!doctype html><title>Build fixture</title>", encoding="utf-8")
        cls.output = cls.root / "output"
        cls.result = builder.build_site(cls.output, web_dir=cls.web)
        cls.catalog = cls.result["catalog"]
        cls.records = {r["case_id"]: r for r in cls.catalog["records"]}

    @classmethod
    def tearDownClass(cls):
        # TemporaryDirectory was created directly under the authorized explorer directory.
        assert cls.root.resolve().is_relative_to(EXPLORER.resolve())
        cls.temp.cleanup()

    def test_counts_match_current_unique_dataset(self):
        manifest = self.source["manifest"]
        self.assertEqual(len(self.records), manifest["input_records"])
        self.assertEqual(Counter(r["role"] for r in self.records.values()),
                         manifest["roles"])
        self.assertEqual(len(self.catalog["taxonomy"]["groups"]), manifest["organization"]["question_groups"])
        self.assertEqual(sum(r["material_count"] for r in self.records.values()), manifest["materials"])
        self.assertEqual(sum(d["base_count"] for d in self.catalog["directions"]), manifest["roles"]["mother"])
        self.assertEqual(sum(d["record_count"] for d in self.catalog["directions"]), manifest["input_records"])

    def test_reference_and_clean_input_are_preserved_and_separate(self):
        for case_id, original in self.source["inputs"].items():
            with self.subTest(case_id=case_id):
                clean = builder.read_json(self.output / "data" / "inputs" / f"{case_id}.json")
                case = builder.read_json(self.output / "data" / "cases" / f"{case_id}.json")
                self.assertEqual(clean, original)
                self.assertEqual(set(clean), builder.INPUT_FIELDS)
                self.assertEqual(case["input"], original)
                self.assertEqual(case["reference"], self.source["references"][case_id])
                self.assertEqual(case["model_results"], self.source["models"].get(case_id, []))
        short = builder.read_json(self.output / "data" / "cases" / "Q0ac46acceb3a.json")
        self.assertIsNone(short["reference"]["answer_status"])

    def test_run_status_keeps_technical_missing_distinct(self):
        manifest = self.source["manifest"]
        self.assertEqual(Counter(r["run_status"] for r in self.records.values()),
                         {"completed": manifest["model_statuses"]["completed"],
                          "technical_missing": manifest["model_statuses"]["technical_missing"],
                          "unrun": manifest["input_records"] - len(self.source["models"])})
        missing = self.records["q-b661af922134036d"]
        self.assertEqual(missing["run_status"], "technical_missing")
        self.assertEqual(missing["completed_run_count"], 0)
        self.assertEqual(missing["run_count"], 1)
        self.assertEqual(sum(r["run_count"] for r in self.records.values()), manifest["model_slots"])

    def test_direct_condition_relationships_are_not_flattened(self):
        base = self.records["q-83de9c2a1fc7"]
        self.assertEqual(base["associated_counts"], {"variant": 9, "diagnostic": 0, "independent_step": 24})
        self.assertEqual(self.records["q-64fdefb56e85"]["parent_id"], "q-39c5ae496f2f")
        for condition in ("q-39c5ae496f2f", "q-64fdefb56e85"):
            steps = [r for r in self.records.values() if r["role"] == "independent_step" and r["parent_id"] == condition]
            self.assertEqual(len(steps), 3)
            self.assertTrue(all(r["base_id"] == base["case_id"] for r in steps))
        for record in self.records.values():
            self.assertEqual(self.records[record["base_id"]]["role"], "mother")
            if record["parent_id"]:
                self.assertIn(record["parent_id"], self.records)

    def test_search_index_only_uses_actual_question_and_materials(self):
        for case_id, record in self.records.items():
            source_input = self.source["inputs"][case_id]
            self.assertEqual(record["search_text"], "\n".join(
                [source_input["question"], *(m["text"] for m in source_input["materials"])]))

    def test_downloads_are_byte_exact_and_source_hashes_unchanged(self):
        for name, expected in self.source["source_hashes"].items():
            self.assertEqual(builder.sha256(self.output / "data" / "downloads" / name), expected)
            self.assertEqual(builder.sha256(builder.DATASET / name), expected)
            self.assertEqual(self.catalog["source_hashes"][name], expected)

    def test_builder_refuses_source_and_outside_output_paths(self):
        for path in (EXPLORER, builder.WEB, builder.DATASET, EXPLORER.parent / "outside-output"):
            with self.subTest(path=path), self.assertRaises(builder.BuildError):
                builder.checked_output(path)
        with self.assertRaises(builder.BuildError):
            builder.safe_generated_path(self.output, "../outside.json")

    def test_rebuild_prunes_only_previously_generated_stale_files(self):
        stale = self.output / "obsolete-generated.js"
        stale.write_text("old", encoding="utf-8")
        keep = self.output / "user-note.txt"
        keep.write_text("keep", encoding="utf-8")
        info_path = self.output / builder.BUILD_INFO
        info = builder.read_json(info_path)
        info["generated_files"].append(stale.name)
        info_path.write_text(json.dumps(info), encoding="utf-8")
        builder.build_site(self.output, web_dir=self.web)
        self.assertFalse(stale.exists())
        self.assertEqual(keep.read_text(encoding="utf-8"), "keep")


if __name__ == "__main__":
    unittest.main()
