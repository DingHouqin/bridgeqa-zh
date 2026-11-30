"""Read-only exports for experiment and method pages.

The canonical inputs remain in [the unique dataset](../data/hongloumeng/README.md).
Only the explicit document allowlist below is copied to the static site.
"""

from __future__ import annotations

from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit


ROLE_LABELS = {
    "mother": "基础题", "variant": "不同出法", "diagnostic": "检查题",
    "independent_step": "拆分小题",
}
RUNS = [
    ("deletion", "deletion-review-v2-20261022-locked-blind", "亲属关系与删证", "核对不同材料条件下的作答状态、答案及支持依据。", "删证与独立语义复核"),
    ("graph-pilot", "graph_pilot_v20:selected-first-response", "原著证据组合", "阅读原著证据组合后完成关系查询。", "A / L / C 首次作答记录"),
    ("natural-goal", "natural_goal_v21:selected-first-response", "自然目标问题", "用自然问法检验关系链与任务目标。", "A / L / C 首次作答记录"),
    ("adversarial", "adversarial_axes_v23:selected-first-response", "材料干扰与步骤检查", "分开观察主任务、检查题和独立步骤的表现。", "项目逐跳指标 v22"),
    ("nested", "nested_relations_v24:selected-first-response", "原著人物的嵌套关系", "观察当前保留的原著人物嵌套关系任务。", "项目逐跳指标 v22"),
    ("graph-expansion", "graph-expansion-v26-deepseek-first-r2", "关系证据扩展", "查看扩展关系证据中的首次作答及独立复核。", "A / L / C 首次作答记录"),
    ("scenario", "scenario-expansion-v12-primary-12", "比较、计数等操作", "分别检查作答状态、最终答案、最后一步结论和可见证明。", "操作任务的分项语义复核"),
    ("role-wording", "scenario-expansion-v12-role-wording-followup", "角色问法修订", "查看角色问法调整后保存的一次历史作答。", "操作任务的分项语义复核"),
]
RUN_LIMITS = [
    "只统计当前统一题库仍保留的记录；历史批次原始计划可能包含已经移除的题。",
    "历史输入、原答与原评分原样保留；统一格式没有重新调用模型或重新判分。",
    "指标分布只描述本次运行的完整作答，不合成跨协议总分，不外推正式能力排名。",
]
METRIC_LABELS = {
    "A": "答案与作答状态", "L": "外显证明", "C": "完整输出合同",
    "pass@1": "独立单跳准确率（项目 pass@1）",
    "pass@5": "连续推进深度（项目 pass@5）",
    "pass^5": "完整目标成功（项目 pass^5）",
    "status_correct": "作答状态正确", "final_answer_semantically_correct": "最终答案语义正确",
    "proof_supported_by_actual_member": "证明由当前材料支持", "all_quotes_located": "引文可定位",
    "semantic_task_success": "语义任务成功", "unresolved_dispute": "仍有未决争议",
    "status": "作答状态", "final_answer": "最终答案", "last_step_conclusion": "最后一步结论",
    "proof_and_observable_steps_completeness": "证明与可见步骤完整性",
}

# These are readable source documents, not a recursive repository export.
DOCUMENTS = [
    ("construction", "构题机制与质量控制", "QA_Generator/README.md"),
    ("architecture", "构题路线与信息边界", "QA_Generator/architecture.md"),
    ("dataset", "唯一题库与字段说明", "data/hongloumeng/README.md"),
    ("classification", "题目分类与关联目录", "data/hongloumeng/classification.md"),
    ("wording-update", "2026-11-30 问法更新与逐题对照", "data/hongloumeng/wording-update-20261130.md"),
    ("scoring", "评分协议选择指南", "evaluation/SCORING_GUIDE.md"),
    ("scoring-original", "A / L / C 完整说明与历史判例", "evaluation/SCORING_GUIDE_v15.md"),
    ("hop-metrics", "项目逐跳指标", "evaluation/hop_metrics_v22/README.md"),
    ("sampling-metrics", "同题重复采样指标", "evaluation/pass_metrics_v15/README.md"),
]

def digest(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def model_conflict(result: dict) -> dict | None:
    configured = result.get("evidence", {}).get("configuration", {}).get("model")
    declared = result.get("model")
    return {"declared_model": declared, "configured_model": configured} if configured and configured != declared else None


def metrics_for(rows: list[dict]) -> list[dict]:
    """Count original labels within one run; never calculate a new success score."""
    complete = [row for row in rows if row["status"] == "completed"]
    keys = sorted({key for row in rows for key in row.get("scores", {})})
    metrics = []
    for key in keys:
        values = Counter()
        statuses = Counter()
        absent = null_scores = 0
        for row in complete:
            value = row.get("scores", {}).get(key)
            if value is None:
                absent += 1
                continue
            values[json.dumps(value, ensure_ascii=False, sort_keys=True)] += 1
            if isinstance(value, dict):
                statuses[value.get("status", "unspecified")] += 1
                null_scores += value.get("score") is None
        scope = "本次运行完整作答中的原有标注分布；不是重评分或合并成功率。"
        if key.startswith("pass"):
            scope += "这里使用项目逐跳定义；名称中的 5 不代表同题五次尝试。未决、不适用及未运行分列。"
        if key in {"A", "L", "C"}:
            scope += "P 为通过，F 为失败，U 为需复核；按本批历史合同解释。"
        metrics.append({
            "key": key, "label": METRIC_LABELS.get(key, key), "scope": scope,
            "denominator": len(complete), "technical_missing_excluded": len(rows) - len(complete),
            "value_counts": [{"value": json.loads(value), "count": count} for value, count in sorted(values.items())],
            "missing_count": absent, "score_missing_count": null_scores, "status_counts": dict(statuses),
        })
    return metrics


def make_research(source: dict) -> tuple[dict, dict[str, dict]]:
    by_run = defaultdict(list)
    for rows in source["models"].values():
        for row in rows:
            by_run[row["run_id"]].append(row)
    expected = {row[1] for row in RUNS}
    if set(by_run) != expected:
        raise ValueError("Actual runs differ from the reviewed run descriptions")
    coverage = []
    for role, label in ROLE_LABELS.items():
        cases = [key for key, ref in source["references"].items() if ref["family"]["role"] == role]
        states = Counter()
        for case_id in cases:
            statuses = {row["status"] for row in source["models"].get(case_id, [])}
            states["completed" if "completed" in statuses else "technical_missing" if statuses else "unrun"] += 1
        coverage.append({"role": role, "label": label, "total": len(cases), **{key: states[key] for key in ("completed", "technical_missing", "unrun")}})
    summaries, details = [], {}
    for identity, run_id, title, purpose, protocol in RUNS:
        rows = by_run[run_id]
        records, conflicts = [], []
        for row in rows:
            case_id = row["case_id"]
            ref = source["references"][case_id]
            conflict = model_conflict(row)
            if conflict:
                conflicts.append({"case_id": case_id, **conflict})
            records.append({
                "case_id": case_id, "question": source["inputs"][case_id]["question"],
                "current_role": ref["family"]["role"], "base_id": ref["annotations"]["organization"]["base_case_id"],
                "status": row["status"], "model": row["model"], "result_id": row["result_id"],
                "model_conflict": conflict, "scores": row["scores"],
            })
        limits = list(RUN_LIMITS)
        if identity in {"adversarial", "nested"}:
            limits.append("项目逐跳指标不等于同题重复采样；未执行的独立单跳指标保持未运行。")
        if conflicts:
            limits.append("技术缺失槽的模型名登记与配置字段存在冲突；两者并列保留，不推定实际完成模型。")
        summary = {
            "id": identity, "run_id": run_id, "title": title, "purpose": purpose,
            "protocol": protocol, "limits": limits, "slots": len(rows),
            "completed": sum(row["status"] == "completed" for row in rows),
            "technical_missing": sum(row["status"] == "technical_missing" for row in rows),
            "models": sorted({row["model"] for row in rows}), "model_conflicts": conflicts,
            "role_counts": dict(Counter(row["current_role"] for row in records)),
            "metrics": metrics_for(rows), "case_ids": [row["case_id"] for row in records],
            "path": f"data/runs/{identity}.json",
        }
        summaries.append(summary)
        details[identity] = {**summary, "records": records}
    manifest = source["manifest"]
    return {
        "totals": {"records": len(source["inputs"]), "slots": manifest["model_slots"],
                   "completed": manifest["model_statuses"]["completed"],
                   "technical_missing": manifest["model_statuses"]["technical_missing"],
                   "unrun": sum(row["unrun"] for row in coverage)},
        "coverage": coverage, "runs": summaries,
        "limitations": [*RUN_LIMITS, "100 条未运行不是失败；未登记的答案状态也不是不可答。", "152 道基础题和 138 个浏览组都不能直接充当统计独立样本数。"],
    }, details


def export_supplement(source: dict, project: Path, write_json, copy_file) -> dict:
    """Export reviewed sources through the builder's safe, tracked write callbacks."""
    project = Path(project).resolve()
    source_hashes, documents = {}, []
    # The builder exports these canonical files before the document links resolve.
    source_urls = {
        (source["dataset_dir"] / name).resolve(): f"data/downloads/{name}"
        for name in source["source_hashes"]
    }
    for identity, title, source_path in DOCUMENTS:
        original = project / source_path
        path = original.resolve()
        if original.is_symlink() or not path.is_relative_to(project) or not path.is_file():
            raise ValueError(f"Invalid explicitly selected document: {source_path}")
        destination = f"data/docs/{identity}.md"
        fingerprint = digest(path)
        source_hashes[source_path] = fingerprint
        copy_file(path, destination)
        documents.append({"id": identity, "title": title, "path": destination,
                          "source_path": source_path, "bytes": path.stat().st_size,
                          "sha256": fingerprint})
        source_urls[path] = destination

    # Line anchors in the current catalog refer to physical JSONL lines. Resolve
    # them from those exact source files, never historical IDs or array positions.
    case_line_routes = {}
    for filename in ("references.jsonl", "inputs.jsonl"):
        path = (source["dataset_dir"] / filename).resolve()
        routes = {}
        for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if not line.strip():
                continue
            case_id = json.loads(line)["case_id"]
            if case_id not in source["inputs"]:
                raise ValueError(f"Document line points outside the current dataset: {filename}:{line_number}")
            routes[str(line_number)] = f"#/case/{case_id}"
        case_line_routes[path] = routes

    # Resolve only known exported local targets; the UI must render all other local
    # links as unavailable text. Never create filesystem, file:// or arbitrary routes.
    for document in documents:
        original_file = project / document["source_path"]
        mapping = {}
        text = original_file.read_text(encoding="utf-8")
        for target in re.findall(r"\]\(([^\s)]+)(?:\s+[^)]*)?\)", text):
            clean = target.strip("<>")
            parsed = urlsplit(clean)
            if parsed.scheme in {"http", "https"} and parsed.netloc:
                mapping[target] = clean
            elif clean.startswith("#"):
                mapping[target] = clean
            elif not parsed.scheme and not parsed.netloc:
                local = (original_file.parent / unquote(parsed.path)).resolve()
                line_anchor = re.fullmatch(r"L([1-9][0-9]*)", parsed.fragment)
                if local in case_line_routes and line_anchor:
                    mapping[target] = case_line_routes[local].get(line_anchor.group(1))
                else:
                    mapped = source_urls.get(local)
                    mapping[target] = mapped + ("#" + parsed.fragment if parsed.fragment else "") if mapped else None
            else:
                mapping[target] = None
        document["link_map"] = mapping

    research, runs = make_research(source)
    write_json("data/research.json", research)
    for identity, data in runs.items():
        write_json(f"data/runs/{identity}.json", data)
    write_json("data/documents.json", {"documents": documents, "source_hashes": source_hashes})
    return {"source_hashes": source_hashes, "run_count": len(runs)}
