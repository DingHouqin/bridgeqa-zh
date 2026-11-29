"""Build the approved explorer from the unique dataset, without third-party packages.

Source contract: [unique dataset](../data/hongloumeng/README.md).
Website source and usage: [explorer README](README.md).
Generated outputs are disposable projections; edit the unique dataset, never its projections.
"""

from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
from pathlib import Path
import re
import shutil
import zipfile


EXPLORER = Path(__file__).resolve().parent
PROJECT = EXPLORER.parent
DATASET = PROJECT / "data" / "hongloumeng"
WEB = EXPLORER / "web"
DEFAULT_OUTPUT = EXPLORER / "dist"
INPUT_FIELDS = {"case_id", "instruction", "question", "materials", "answer_policy", "output_contract"}
ROLES = {"mother", "variant", "diagnostic", "independent_step"}
ATTACHED_ROLES = ("variant", "diagnostic", "independent_step")
DOWNLOAD_FILES = (
    "inputs.jsonl", "references.jsonl", "model-results.jsonl", "aliases.json",
    "directions.json", "taxonomy.json", "schema.json", "manifest.json",
)
BUILD_INFO = "build-info.json"
DOWNLOAD_ARCHIVE = "data/downloads/bridgeqa-hongloumeng.zip"


class BuildError(ValueError):
    """A build would publish inconsistent data or write outside its output area."""


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def read_jsonl(path: Path) -> list[dict]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def index_unique(rows: list[dict], key: str, label: str) -> dict[str, dict]:
    result = {}
    for row in rows:
        identity = row[key]
        if identity in result:
            raise BuildError(f"Duplicate {label}: {identity}")
        result[identity] = row
    return result


def load_source(dataset_dir: Path = DATASET) -> dict:
    """Read and validate relationships before creating any browser projection."""
    dataset_dir = Path(dataset_dir).resolve()
    manifest = read_json(dataset_dir / "manifest.json")
    source_hashes = {name: sha256(dataset_dir / name) for name in DOWNLOAD_FILES}
    for name, expected in manifest["files"].items():
        actual = sha256(dataset_dir / name)
        if actual != expected:
            raise BuildError(f"Source hash mismatch: {name}")

    input_rows = read_jsonl(dataset_dir / "inputs.jsonl")
    reference_rows = read_jsonl(dataset_dir / "references.jsonl")
    model_rows = read_jsonl(dataset_dir / "model-results.jsonl")
    inputs = index_unique(input_rows, "case_id", "input")
    references = index_unique(reference_rows, "case_id", "reference")
    index_unique(model_rows, "result_id", "model result")
    directions = read_json(dataset_dir / "directions.json")
    taxonomy = read_json(dataset_dir / "taxonomy.json")
    groups = index_unique(taxonomy["groups"], "id", "group")
    if inputs.keys() != references.keys():
        raise BuildError("Inputs and references have different case coverage")
    if len(inputs) != manifest["input_records"] or len(references) != manifest["reference_records"]:
        raise BuildError("Manifest record count disagrees with source")
    if len(model_rows) != manifest["model_slots"]:
        raise BuildError("Manifest model slot count disagrees with source")

    models = defaultdict(list)
    for result in model_rows:
        if result["case_id"] not in inputs:
            raise BuildError(f"Model result has no input: {result['case_id']}")
        if result["status"] not in {"completed", "technical_missing"}:
            raise BuildError(f"Unsupported model status: {result['status']}")
        models[result["case_id"]].append(result)
    if Counter(r["status"] for r in model_rows) != manifest["model_statuses"]:
        raise BuildError("Manifest model status counts disagree with source")

    role_counts = Counter()
    direction_counts = Counter()
    base_direction_counts = Counter()
    material_count = 0
    for case_id, model_input in inputs.items():
        if not re.fullmatch(r"[A-Za-z0-9_-]+", case_id):
            raise BuildError(f"Unsafe case filename: {case_id}")
        if set(model_input) != INPUT_FIELDS:
            raise BuildError(f"Input does not have exactly six fields: {case_id}")
        reference = references[case_id]
        family = reference["family"]
        org = reference["annotations"]["organization"]
        role = family["role"]
        base_id = org["base_case_id"]
        parent_id = family["parent_case_id"]
        if role not in ROLES:
            raise BuildError(f"Unknown role: {case_id}")
        if base_id not in references or references[base_id]["family"]["role"] != "mother":
            raise BuildError(f"Missing or invalid base: {case_id}")
        if role == "mother" and (case_id != base_id or parent_id is not None):
            raise BuildError(f"Invalid base relationship: {case_id}")
        if role != "mother" and parent_id not in references:
            raise BuildError(f"Missing immediate parent: {case_id}")
        if org["group_id"] not in groups or base_id not in groups[org["group_id"]]["base_case_ids"]:
            raise BuildError(f"Invalid browse group: {case_id}")
        if reference["direction"] not in directions:
            raise BuildError(f"Unknown content direction: {case_id}")
        if set(org["task_types"]) - taxonomy["task_types"].keys():
            raise BuildError(f"Unknown task label: {case_id}")
        if org["operation"] not in taxonomy["operations"]:
            raise BuildError(f"Unknown operation: {case_id}")
        if reference["question"] != model_input["question"]:
            raise BuildError(f"Question disagrees with reference: {case_id}")
        source_materials = {m["id"]: m for m in reference["materials"]}
        if len(source_materials) != len(model_input["materials"]):
            raise BuildError(f"Material coverage mismatch: {case_id}")
        for material in model_input["materials"]:
            if set(material) != {"id", "text"} or material["id"] not in source_materials:
                raise BuildError(f"Invalid input material: {case_id}")
            if material["text"] != source_materials[material["id"]]["modern"]:
                raise BuildError(f"Material text disagrees with reference: {case_id}")
        seen = set()
        cursor = case_id
        while references[cursor]["family"]["parent_case_id"] is not None:
            if cursor in seen:
                raise BuildError(f"Cyclic parent relationship: {case_id}")
            seen.add(cursor)
            cursor = references[cursor]["family"]["parent_case_id"]
            if cursor not in references:
                raise BuildError(f"Missing ancestor: {case_id}")
            if references[cursor]["annotations"]["organization"]["base_case_id"] != base_id:
                raise BuildError(f"Parent crosses base questions: {case_id}")
        if cursor != base_id:
            raise BuildError(f"Parent chain does not reach declared base: {case_id}")
        role_counts[role] += 1
        direction_counts[reference["direction"]] += 1
        if role == "mother":
            base_direction_counts[reference["direction"]] += 1
        material_count += len(model_input["materials"])

    if role_counts != manifest["roles"] or material_count != manifest["materials"]:
        raise BuildError("Manifest roles or material count disagrees with source")
    if direction_counts != manifest["direction_counts"] or base_direction_counts != manifest["base_direction_counts"]:
        raise BuildError("Manifest direction counts disagree with source")
    if len(groups) != manifest["organization"]["question_groups"]:
        raise BuildError("Manifest group count disagrees with source")
    return {
        "dataset_dir": dataset_dir, "manifest": manifest, "source_hashes": source_hashes,
        "inputs": inputs, "references": references, "models": dict(models),
        "directions": directions, "taxonomy": taxonomy,
    }


def make_catalog(source: dict) -> dict:
    references = source["references"]
    attached = defaultdict(Counter)
    for reference in references.values():
        role = reference["family"]["role"]
        if role in ATTACHED_ROLES:
            attached[reference["annotations"]["organization"]["base_case_id"]][role] += 1
    records = []
    for case_id, model_input in source["inputs"].items():
        reference = references[case_id]
        family = reference["family"]
        org = reference["annotations"]["organization"]
        model_results = source["models"].get(case_id, [])
        completed = sum(result["status"] == "completed" for result in model_results)
        missing = sum(result["status"] == "technical_missing" for result in model_results)
        records.append({
            "case_id": case_id,
            "question": model_input["question"],
            "direction_id": reference["direction"],
            "direction_label": source["directions"][reference["direction"]],
            "secondary_directions": org["secondary_directions"],
            "role": family["role"],
            "base_id": org["base_case_id"],
            "parent_id": family["parent_case_id"],
            "group_id": org["group_id"],
            "task_types": org["task_types"],
            "operation": org["operation"],
            "condition": family["condition"],
            "material_count": len(model_input["materials"]),
            "material_characters": sum(len(m["text"]) for m in model_input["materials"]),
            "run_status": "completed" if completed else "technical_missing" if missing else "unrun",
            "run_count": len(model_results),
            "completed_run_count": completed,
            "technical_missing_count": missing,
            "associated_counts": {role: attached[org["base_case_id"]][role] for role in ATTACHED_ROLES},
            "search_text": "\n".join([model_input["question"], *(m["text"] for m in model_input["materials"])]),
        })
    manifest = source["manifest"]
    return {
        "meta": manifest,
        "source_hashes": source["source_hashes"],
        "directions": [{"id": key, "label": label,
                        "base_count": manifest["base_direction_counts"].get(key, 0),
                        "record_count": manifest["direction_counts"].get(key, 0)}
                       for key, label in source["directions"].items()],
        "taxonomy": source["taxonomy"],
        "records": records,
    }


def checked_output(output_dir: Path) -> Path:
    output = Path(output_dir).resolve()
    if output == EXPLORER or not output.is_relative_to(EXPLORER):
        raise BuildError("Output must be a child directory of explorer/")
    if output == WEB or output.is_relative_to(WEB) or WEB.is_relative_to(output):
        raise BuildError("Output must not contain or overwrite explorer/web/")
    if output.exists() and not output.is_dir():
        raise BuildError("Output path is not a directory")
    if output.exists() and any(output.iterdir()) and not (output / BUILD_INFO).is_file():
        raise BuildError("Nonempty output has no generated build marker; refusing to overwrite")
    return output


def safe_generated_path(output: Path, relative: str) -> Path:
    path = (output / relative).resolve()
    if path == output or not path.is_relative_to(output):
        raise BuildError(f"Generated file escapes output directory: {relative}")
    return path


def build_site(output_dir: Path = DEFAULT_OUTPUT, *, web_dir: Path = WEB,
               dataset_dir: Path = DATASET) -> dict:
    source = load_source(dataset_dir)
    web_dir = Path(web_dir).resolve()
    if not (web_dir / "index.html").is_file():
        raise BuildError(f"Website entry is missing: {web_dir / 'index.html'}")
    output = checked_output(output_dir)
    previous = read_json(output / BUILD_INFO) if (output / BUILD_INFO).is_file() else None
    if previous and previous.get("generator") != "bridgeqa-explorer":
        raise BuildError("Output marker belongs to another generator")
    old_files = previous.get("generated_files", []) if previous else []
    # Validate every recorded path before any output mutations, including stale cleanup.
    for relative in old_files:
        safe_generated_path(output, relative)
    output.mkdir(parents=True, exist_ok=True)
    generated = []

    def write_json(relative: str, value):
        destination = safe_generated_path(output, relative)
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
        generated.append(relative)

    def copy_file(path: Path, relative: str):
        destination = safe_generated_path(output, relative)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, destination)
        generated.append(relative)

    for path in sorted(web_dir.rglob("*")):
        if not path.is_file():
            continue
        if path.is_symlink() or not path.resolve().is_relative_to(web_dir):
            raise BuildError(f"Website source contains an external link: {path}")
        relative = path.relative_to(web_dir).as_posix()
        if relative == BUILD_INFO or relative.startswith("data/"):
            raise BuildError(f"Website source uses a reserved generated path: {relative}")
        copy_file(path, relative)

    catalog = make_catalog(source)
    write_json("data/catalog.json", catalog)
    for case_id, model_input in source["inputs"].items():
        write_json(f"data/cases/{case_id}.json", {
            "input": model_input,
            "reference": source["references"][case_id],
            "model_results": source["models"].get(case_id, []),
        })
        write_json(f"data/inputs/{case_id}.json", model_input)
    for name in DOWNLOAD_FILES:
        copy_file(source["dataset_dir"] / name, f"data/downloads/{name}")
    archive_path = safe_generated_path(output, DOWNLOAD_ARCHIVE)
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    manifest = source["manifest"]
    archive_readme = (
        "# BridgeQA-ZH 红楼梦统一题库\n\n"
        f"本包含 {len(source['inputs'])} 条记录，其中 {manifest['roles']['mother']} 道基础题；"
        f"历史模型记录 {manifest['model_slots']} 槽，包括 {manifest['model_statuses']['completed']} 份完整作答、"
        f"{manifest['model_statuses']['technical_missing']} 个技术缺失槽。\n\n"
        "本包包含参考答案、证明及历史模型原答。清洁模型输入单独见 [inputs.jsonl](inputs.jsonl)，"
        "参考内容见 [references.jsonl](references.jsonl)，历史作答见 [model-results.jsonl](model-results.jsonl)。"
        "格式统一没有重新运行或重新判分，不合成跨协议总分。\n\n"
        "以下八份题库文件按原字节打包；来源与哈希见 [manifest.json](manifest.json)。"
        "此下载不包含外部参考资料。\n\n"
        + "\n".join(f"- [{name}]({name})" for name in DOWNLOAD_FILES) + "\n"
    )
    # Stable timestamps make the same canonical bytes produce the same archive.
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name in (*DOWNLOAD_FILES, "README.md"):
            content = archive_readme.encode("utf-8") if name == "README.md" else (source["dataset_dir"] / name).read_bytes()
            entry = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, content, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    generated.append(DOWNLOAD_ARCHIVE)
    # Load by sibling path so direct CLI and importlib-based tests use the same module.
    supplement_spec = importlib.util.spec_from_file_location("explorer_supplement", EXPLORER / "supplement.py")
    supplement_module = importlib.util.module_from_spec(supplement_spec)
    supplement_spec.loader.exec_module(supplement_module)
    try:
        supplement = supplement_module.export_supplement(source, PROJECT, write_json, copy_file)
    except ValueError as error:
        raise BuildError(str(error)) from error
    # Remove only files listed by the preceding successful build, never arbitrary files.
    for relative in set(old_files) - set(generated):
        stale = safe_generated_path(output, relative)
        if stale.is_file():
            stale.unlink()
    info = {
        "generator": "bridgeqa-explorer", "generated": True,
        "source_dataset": "data/hongloumeng", "source_hashes": source["source_hashes"],
        "generated_files": sorted(generated),
        "record_count": len(source["inputs"]),
        "base_count": source["manifest"]["roles"]["mother"],
        "supplement_source_hashes": supplement["source_hashes"],
        "run_count": supplement["run_count"],
        "download_archive": {"path": DOWNLOAD_ARCHIVE, "bytes": archive_path.stat().st_size,
                             "sha256": sha256(archive_path)},
    }
    (output / BUILD_INFO).write_text(json.dumps(info, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return {"output_dir": str(output), "catalog": catalog, "build_info": info}


def main() -> int:
    parser = argparse.ArgumentParser(description="Build the local BridgeQA explorer from the unique dataset.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT,
                        help="Generated directory under explorer/ (default: explorer/dist)")
    parser.add_argument("--serve", action="store_true", help="Serve the built site on 127.0.0.1")
    parser.add_argument("--port", type=int, default=8772)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    try:
        result = build_site(args.output_dir)
    except (BuildError, OSError, KeyError, json.JSONDecodeError) as error:
        parser.exit(1, f"Build failed: {error}\n")
    info = result["build_info"]
    print(f"Built {info['base_count']} base questions / {info['record_count']} records: {result['output_dir']}", flush=True)
    if args.serve:
        handler = partial(SimpleHTTPRequestHandler, directory=result["output_dir"])
        try:
            with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
                print(f"Preview: http://127.0.0.1:{args.port}/", flush=True)
                server.serve_forever()
        except KeyboardInterrupt:
            print("Preview stopped.")
        except OSError as error:
            parser.exit(1, f"Preview failed: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
