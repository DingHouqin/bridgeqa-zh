"""Regression checks for retained experiments, method documents, and the dataset ZIP.

Source scope: [unique dataset](../../data/hongloumeng/README.md).
Run with: python -B -m unittest discover -s explorer/tests -p test_supplement.py
"""

import hashlib
import importlib.util
import json
from pathlib import Path
import re
import tempfile
import unittest
import zipfile
from urllib.parse import urlsplit


EXPLORER = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("supplement_builder", EXPLORER / "build.py")
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)


class SupplementTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = builder.load_source()
        cls.temp = tempfile.TemporaryDirectory(prefix=".test-supplement-", dir=EXPLORER)
        cls.root = Path(cls.temp.name)
        cls.web = cls.root / "web"
        cls.web.mkdir()
        (cls.web / "index.html").write_text("<!doctype html><title>Supplement fixture</title>", encoding="utf-8")
        cls.output = cls.root / "output"
        cls.external_sources = {path: builder.sha256(path) for path in (builder.PROJECT / "data/reference-benchmarks/NowMHBench").glob("*.json")}
        cls.result = builder.build_site(cls.output, web_dir=cls.web)
        cls.research = builder.read_json(cls.output / "data/research.json")
        cls.documents = builder.read_json(cls.output / "data/documents.json")

    @classmethod
    def tearDownClass(cls):
        assert cls.root.resolve().is_relative_to(EXPLORER.resolve())
        cls.temp.cleanup()

    def test_actual_run_cohorts_and_current_roles(self):
        manifest = self.source["manifest"]
        self.assertEqual(self.research["totals"], {
            "records": manifest["input_records"], "slots": manifest["model_slots"],
            "completed": manifest["model_statuses"]["completed"],
            "technical_missing": manifest["model_statuses"]["technical_missing"],
            "unrun": manifest["input_records"] - len(self.source["models"]),
        })
        self.assertEqual({r["id"]: r["slots"] for r in self.research["runs"]}, {
            "deletion": 67, "graph-pilot": 18, "natural-goal": 16, "adversarial": 46,
            "nested": 8, "graph-expansion": 15, "scenario": 11, "role-wording": 1,
        })
        originals = {row["result_id"]: row for rows in self.source["models"].values() for row in rows}
        exported = []
        for summary in self.research["runs"]:
            detail = builder.read_json(self.output / summary["path"])
            self.assertEqual(len(detail["records"]), summary["slots"])
            for record in detail["records"]:
                original = originals[record["result_id"]]
                self.assertEqual(original["run_id"], summary["run_id"])
                self.assertEqual(record["scores"], original["scores"])
                self.assertEqual(record["status"], original["status"])
                self.assertEqual(record["current_role"], self.source["references"][record["case_id"]]["family"]["role"])
                exported.append(record["result_id"])
        self.assertEqual(set(exported), set(originals))
        self.assertEqual(len(exported), len(set(exported)))
        bases = next(row for row in self.research["coverage"] if row["role"] == "mother")
        self.assertEqual(bases, {"role": "mother", "label": "基础题", "total": manifest["roles"]["mother"], "completed": 51, "technical_missing": 1, "unrun": 100})

    def test_technical_missing_conflict_and_unrun_metrics_are_not_failures(self):
        nested = builder.read_json(self.output / "data/runs/nested.json")
        missing = next(row for row in nested["records"] if row["status"] == "technical_missing")
        self.assertEqual(missing["case_id"], "q-b661af922134036d")
        self.assertEqual(missing["model_conflict"], {"declared_model": "gpt-6.1-luna", "configured_model": "gpt-6-luna"})
        for metric in nested["metrics"]:
            self.assertEqual(metric["denominator"], 7)
            self.assertEqual(metric["technical_missing_excluded"], 1)
            self.assertEqual(sum(item["count"] for item in metric["value_counts"]) + metric["missing_count"], 7)
        single = next(item for item in nested["metrics"] if item["key"] == "pass@1")
        self.assertEqual(single["status_counts"], {"not_run": 7})
        self.assertEqual(single["score_missing_count"], 7)
        self.assertTrue(all(item["value"]["score"] is None for item in single["value_counts"]))
        self.assertNotIn("score", self.research)

    def test_dataset_zip_contains_exactly_the_current_originals(self):
        archive_path = self.output / builder.DOWNLOAD_ARCHIVE
        with zipfile.ZipFile(archive_path) as archive:
            self.assertEqual(archive.namelist(), [*builder.DOWNLOAD_FILES, "README.md"])
            self.assertIsNone(archive.testzip())
            for name, expected in self.source["source_hashes"].items():
                self.assertEqual(hashlib.sha256(archive.read(name)).hexdigest(), expected)
                self.assertEqual(archive.read(name), (builder.DATASET / name).read_bytes())
            readme = archive.read("README.md").decode("utf-8")
            manifest = self.source["manifest"]
            for phrase in (f"{manifest['input_records']} 条记录", f"{manifest['roles']['mother']} 道基础题",
                           f"{manifest['model_slots']} 槽", f"{manifest['model_statuses']['completed']} 份完整作答",
                           f"{manifest['model_statuses']['technical_missing']} 个技术缺失槽", "包含参考答案", "不包含外部参考资料"):
                self.assertIn(phrase, readme)
        info = self.result["build_info"]
        self.assertIn(builder.DOWNLOAD_ARCHIVE, info["generated_files"])
        self.assertEqual(info["download_archive"]["sha256"], builder.sha256(archive_path))
        self.assertEqual(info["download_archive"]["bytes"], archive_path.stat().st_size)

    def test_external_sources_remain_intact_and_are_not_exported(self):
        # External downloads are optional in the Pages source checkout. When
        # present locally, verify every captured original; export exclusion is
        # checked below even when the external directory does not exist.
        for path, expected in self.external_sources.items():
            self.assertTrue(path.is_file())
            self.assertEqual(builder.sha256(path), expected)
        self.assertFalse((self.output / "data/resources.json").exists())
        self.assertNotIn("external_count", self.result["build_info"])
        generated = self.result["build_info"]["generated_files"]
        self.assertFalse(any(path.startswith(("data/external/", "data/downloads/external/")) for path in generated))
        self.assertEqual(set(self.documents), {"documents", "source_hashes"})

    def test_rebuild_cleans_only_tracked_previous_external_exports(self):
        obsolete = ["data/resources.json", "data/external/musique.json",
                    "data/downloads/external/musique-zh.json", "data/docs/references.md",
                    "data/docs/hotpotqa.md", "data/docs/clutrr.md"]
        for relative in obsolete:
            path = self.output / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("old generated projection", encoding="utf-8")
        keep = self.output / "data/external/user-note.txt"
        keep.write_text("untracked note", encoding="utf-8")
        marker_path = self.output / builder.BUILD_INFO
        marker = builder.read_json(marker_path)
        marker["generated_files"].extend(obsolete)
        marker_path.write_text(json.dumps(marker), encoding="utf-8")
        archive_before = builder.sha256(self.output / builder.DOWNLOAD_ARCHIVE)
        builder.build_site(self.output, web_dir=self.web)
        for relative in obsolete:
            self.assertFalse((self.output / relative).exists())
        self.assertEqual(keep.read_text(encoding="utf-8"), "untracked note")
        self.assertEqual(builder.sha256(self.output / builder.DOWNLOAD_ARCHIVE), archive_before)

    def test_byte_exact_downloads_and_document_allowlist(self):
        documents = self.documents["documents"]
        self.assertEqual(len(documents), 9)
        self.assertEqual({item["id"] for item in documents}, {"construction", "architecture", "dataset", "classification", "wording-update", "scoring", "scoring-original", "hop-metrics", "sampling-metrics"})
        for item in documents:
            original = builder.PROJECT / item["source_path"]
            generated = self.output / item["path"]
            self.assertEqual(builder.sha256(original), item["sha256"])
            self.assertEqual(builder.sha256(generated), item["sha256"])
            self.assertEqual(generated.stat().st_size, item["bytes"])
        for document in self.documents["documents"]:
            for target in document["link_map"].values():
                if target is None or target.startswith("#"):
                    continue
                parsed = urlsplit(target)
                if parsed.scheme:
                    self.assertIn(parsed.scheme, {"http", "https"})
                else:
                    local = (self.output / parsed.path).resolve()
                    self.assertTrue(local.is_relative_to(self.output.resolve()))
                    self.assertTrue(local.is_file(), target)
        self.assertEqual(self.result["build_info"]["supplement_source_hashes"], self.documents["source_hashes"])
        self.assertEqual(self.result["build_info"]["run_count"], 8)

    def test_classification_line_links_open_the_actual_current_case(self):
        document = next(item for item in self.documents["documents"] if item["id"] == "classification")
        text = (builder.PROJECT / document["source_path"]).read_text(encoding="utf-8")
        targets = re.findall(r"\]\(([^\s)]+)(?:\s+[^)]*)?\)", text)
        references = (builder.DATASET / "references.jsonl").read_text(encoding="utf-8").splitlines()
        inputs = (builder.DATASET / "inputs.jsonl").read_text(encoding="utf-8").splitlines()
        matched = []
        for target in targets:
            anchor = re.fullmatch(r"(references|inputs)\.jsonl#L([1-9][0-9]*)", target)
            if not anchor:
                continue
            lines = references if anchor.group(1) == "references" else inputs
            case_id = json.loads(lines[int(anchor.group(2)) - 1])["case_id"]
            with self.subTest(target=target):
                self.assertEqual(document["link_map"][target], f"#/case/{case_id}")
                self.assertIn(case_id, self.source["inputs"])
            matched.append(case_id)
        self.assertEqual(set(matched), set(self.source["inputs"]))


if __name__ == "__main__":
    unittest.main()
