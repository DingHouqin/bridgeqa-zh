"""Protect edited questions and their unchanged historical evidence.

Source contract: [the unique dataset](../../data/hongloumeng/README.md).
Validation entry point: [the dataset validator](../../src/hongloumeng.py).
"""

from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest


PROJECT = Path(__file__).resolve().parents[2]
DATASET = PROJECT / "data/hongloumeng"
spec = importlib.util.spec_from_file_location("question_revision_validator", PROJECT / "src/hongloumeng.py")
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)


class QuestionRevisionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.inputs = {row["case_id"]: row for row in validator.load_rows(DATASET / "inputs.jsonl")}
        cls.references = {row["case_id"]: row for row in validator.load_rows(DATASET / "references.jsonl")}
        cls.models = validator.load_rows(DATASET / "model-results.jsonl")
        cls.manifest = json.loads((DATASET / "manifest.json").read_text(encoding="utf-8"))
        cls.schema = json.loads((DATASET / "schema.json").read_text(encoding="utf-8"))

    def test_all_source_hashes_and_historical_run_bytes_are_intact(self):
        for name, expected in self.manifest["files"].items():
            with self.subTest(name=name):
                self.assertEqual(hashlib.sha256((DATASET / name).read_bytes()).hexdigest(), expected)
        # This is the entire pre-edit file, including actual requests, raw
        # answers, scores and original unified-input bindings. A new manifest
        # must not silently bless rewritten historical evidence.
        self.assertEqual(hashlib.sha256((DATASET / "model-results.jsonl").read_bytes()).hexdigest(),
                         "13ce12dc74767de0a53cc4607f7a4f0deace094ee08ac1bc0c8c856d97af50f3")

    def test_revision_chain_preserves_the_run_binding_instead_of_retargeting_it(self):
        revised = {cid: ref for cid, ref in self.references.items()
                   if ref["annotations"].get("question_revisions")}
        self.assertEqual(len(revised), self.manifest["wording_update"]["existing_inputs_revised"])
        checked_old_runs = 0
        for row in self.models:
            cid = row["case_id"]
            if cid not in revised:
                continue
            with self.subTest(case_id=cid):
                accepted = validator.historical_input_bindings(self.inputs[cid], revised[cid])
                self.assertIn(row["unified_input_sha256"], accepted)
                self.assertNotEqual(row["unified_input_sha256"], validator.digest(self.inputs[cid]))
                self.assertFalse(row["unified_format_retested"])
                checked_old_runs += 1
        self.assertGreater(checked_old_runs, 0)

    def test_broken_revision_hash_or_previous_question_is_rejected(self):
        cid = "HLM-V2-01-00"
        for field, forged in (("input_sha256", "0" * 64),
                              ("previous_input_sha256", "0" * 64),
                              ("previous_fields", {"question": "未发生过的旧题面"})):
            with self.subTest(field=field):
                ref = deepcopy(self.references[cid])
                ref["annotations"]["question_revisions"][-1][field] = forged
                with self.assertRaises(ValueError):
                    validator.historical_input_bindings(self.inputs[cid], ref)

    def test_wording_history_cannot_authorize_material_edits_or_unknown_run_hashes(self):
        cid = "HLM-V2-01-00"
        ref = deepcopy(self.references[cid])
        ref["annotations"]["question_revisions"][-1]["previous_fields"]["materials"] = []
        with self.assertRaisesRegex(ValueError, "Invalid wording revision fields"):
            validator.historical_input_bindings(self.inputs[cid], ref)
        rows = [deepcopy(row) for row in self.models if row["case_id"] == cid]
        self.assertTrue(rows)
        rows[0]["unified_input_sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Model input binding mismatch"):
            validator.validate_rows([self.inputs[cid]], [self.references[cid]], rows, self.schema)

    def test_every_endpoint_keeps_its_actual_parent_materials_and_is_unrun(self):
        endpoints = [ref for ref in self.references.values()
                     if ref["annotations"]["organization"]["operation"] == "endpoint_only"]
        self.assertEqual(len(endpoints), self.manifest["organization"]["operation_counts"]["endpoint_only"])
        self.assertEqual(len(endpoints), self.manifest["wording_update"]["new_endpoint_variants"])
        run_cases = {row["case_id"] for row in self.models}
        for ref in endpoints:
            cid = ref["case_id"]
            row = self.inputs[cid]
            metadata = ref["annotations"]["endpoint_variant"]
            parent_id = ref["family"]["parent_case_id"]
            with self.subTest(case_id=cid):
                self.assertEqual(ref["family"]["role"], "variant")
                self.assertEqual(metadata["source_case_id"], parent_id)
                self.assertIn(metadata["source_input_sha256"], validator.historical_input_bindings(
                    self.inputs[parent_id], self.references[parent_id]))
                self.assertEqual(row["materials"], self.inputs[parent_id]["materials"])
                self.assertEqual(ref["materials"], self.references[parent_id]["materials"])
                self.assertTrue(metadata["materials_unchanged"])
                self.assertTrue(metadata["no_model_run"])
                self.assertEqual(ref["model_result_refs"], [])
                self.assertNotIn(cid, run_cases)

    def test_endpoint_answers_do_not_inherit_the_old_multiple_target_contract(self):
        for ref in self.references.values():
            if ref["annotations"]["organization"]["operation"] != "endpoint_only":
                continue
            with self.subTest(case_id=ref["case_id"]):
                self.assertTrue(ref["answer"])
                self.assertNotIn("answer_contract", ref["annotations"])
                self.assertNotIn("source_question_metadata", ref["annotations"])
                self.assertIsNone(self.inputs[ref["case_id"]]["output_contract"])
                self.assertEqual(ref["proof_witnesses"], [])
                self.assertIsNone(ref["proof_graph"])
                self.assertIsNone(ref["proof_requirements"])
                self.assertEqual(ref["review"]["status"], "pending_independent_review")
        example = next(ref for ref in self.references.values()
                       if ref["annotations"].get("endpoint_variant", {}).get("source_case_id") == "Q0ac46acceb3a")
        self.assertEqual(example["answer"], ["算盘"])
        self.assertNotIn("迎春", self.inputs[example["case_id"]]["question"])


if __name__ == "__main__":
    unittest.main()
