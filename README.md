# BridgeQA-ZH

**在线体验**　[https://dinghouqin.github.io/bridgeqa-zh/](https://dinghouqin.github.io/bridgeqa-zh/)

BridgeQA-ZH 是一套基于《红楼梦》叙事材料的中文问答基准，考察模型能否在给定材料中找到证据、串联关系，并判断证据是否足以支持结论。题目覆盖 **152 道母题、1,516 份独立输入、6 个研究方向**。

[题目](data/questions.jsonl) · [分类字典](data/taxonomy.json) · [统一 Schema](schema.json) · [术语](GLOSSARY.md) · [Qwen3.5-4B 成绩](runs/qwen3.5-4b/summary.json)

## 模型评测记录

每个模型的作答、评分和汇总单独存放。各次评测覆盖的题目不同，准确率和严格通过率均按该次评测的已判数计算。

- [Qwen3.5-4B](runs/qwen3.5-4b/README.md) 覆盖全库 1,516 题，其中 1,509 题可判。
- [DeepSeek-V4.1-Flash-1017](runs/deepseek-v4.1-flash-1017/README.md) 覆盖六个研究方向的分层样本，共 193 题，全部可判。
- [DeepSeek-V4.1-Flash-1214](runs/deepseek-v4.1-flash-1214/README.md) 覆盖 95 组夹页对照实验，共 285 道困难题，全部可判。

## 从一道题读懂实验

> **T240**　娘娘让大家猜灯谜时，太监报出的两位未猜中者中，哪一位是贾赦的女儿？请写姓名。

材料 `BH06` 给出没猜中的人是二小姐和三爷。材料 `BH01` 说明二小姐是贾赦的女儿迎春。把两段信息连起来，答案是 **迎春**。

对照组 `C048` 用四种人物称名考察同一条关系。每题只向模型展示该题的题干和材料，分别独立作答。

| 题号 | 条件 | 参考答案 | Qwen3.5-4B 回答 | 内容正确 | 严格通过 |
|---|---|---|---|---|---|
| T240 | 基础题 | 迎春 | 迎春 | 是 | 是 |
| T1029 | 人名互换 | 空空道人 | 空空道人 | 是 | 是 |
| T080 | 新拟人名 | 路稀客 | 路稀客 | 是 | 否 |
| T966 | 物品式人名 | 巩茶盅 | 巩茶盅 | 是 | 是 |

T080 的人物和关系均正确，但模型引用的第二段文字无法在该题的 `BH06` 中连续定位。这道题计入答对数，未计入严格通过数。

## 六类任务与 Qwen3.5-4B 表现

| 研究方向 | 主要考察内容 | 输入 | 已判 | 答对 | 准确率 | 严格通过 | 严格通过率 |
|---|---|---:|---:|---:|---:|---:|---:|
| A1 基础多跳推理 | 跨材料关联人物、事件和关系 | 152 | 151 | 121 | 80.13% | 91 | 60.26% |
| A2 证据依赖性 | 增删证据、改变干扰位置或拆分问题后，能否依据材料作答 | 215 | 215 | 194 | 90.23% | 159 | 73.95% |
| A3 先验知识干扰 | 改变人物称名后，能否按文中关系识别人和事 | 456 | 453 | 319 | 70.42% | 233 | 51.43% |
| A4 跨事件组合推理 | 跨情节定位人物，结合正文和夹页线索推导结论 | 243 | 242 | 101 | 41.74% | 25 | 10.33% |
| A5 反事实推理能力 | 关键事实改变后，能否按当前材料推出对应结论 | 72 | 72 | 57 | 79.17% | 20 | 27.78% |
| A6 复杂逻辑与可答性判断 | 联立约束、计算和排序，识别缺证、多义与冲突 | 378 | 376 | 45 | 11.97% | 11 | 2.93% |
| **合计** | **Qwen3.5-4B** | **1,516** | **1,509** | **837** | **55.47%** | **539** | **35.72%** |

**准确率**是内容正确数除以已判数。**严格通过率**是内容、可答状态、证据充分性、引文定位四项同时通过的题数除以已判数。全库有 1,509 份可判，其中 2 份在截断前已给出可判答案。另有 7 份未返回最终答案，不计入分母。

每份输入按实验目的归入一个方向。

- A4 包括跨事件定位 48 份、长问 54 份、短问 36 份和叙事情节衔接 105 份。
- A5 有 12 组实验，每组分别设置基准、仅换名、仅改事实、同时换名改事实、删关键证据、等长删无关文字六种条件。
- A6 包括封包与回条、轮值配对、递送时辰各 60 份，缺证判断与问法限定 27 份，以及交割、结账、排序等任务 171 份。

### 夹页对照实验

夹页是穿插在正文中的补充记录。95 组实验中，35 组考察叙事情节衔接（A4），60 组考察多条约束下的推理和可答性判断（A6）。每组三题独立作答。基准题与改写题共用题干，只改动一条关键记录。第三题分别考察更换查询目标（42 组）、缺证（38 组）、两个场次均符合题意（7 组）、记录冲突（4 组）或删除无关旁记（4 组）。

例如，C278 问诗社监察结清了多少两开销。T1504 中监察领竹签，按三十两的三成结算，答案为九两。T1277 中监察领兰签，按七成结算，答案为二十一两。T1268 缺少确定领签人的证据，两种金额都有可能，材料不足以确定答案。

## 如何取数

所有 JSON 和 JSONL 文件均使用 UTF-8，JSONL 每行一条记录。用 `case_id` 关联题目、设计、参考、作答和评分。模型数据另由 `run_id` 区分运行。

下表和读取示例以 Qwen3.5-4B 为例。读取其他模型时，请从该模型的 `scores.jsonl` 选取已测题号。DeepSeek 的原始回答保留了送测时的编号，关联标准题库时使用记录外层的 `case_id`。

| 文件 | 内容 |
|---|---|
| [questions.jsonl](data/questions.jsonl) | 每份输入一行，含题干、有序材料、母题、直接关联题和分类 |
| [materials.jsonl](data/materials.jsonl) | 1,420 段题面正文，按 `text_id` 查找，共被引用 5,913 次 |
| [passages.jsonl](data/passages.jsonl) | 325 段文学底本及章回或叙事单元，按 `passage_id` 查找 |
| [protocol.json](data/protocol.json) | 统一作答说明、答案规则与输出格式 |
| [references.jsonl](data/references.jsonl) | 参考答案、可答状态、证明、证据和顺序要求 |
| [taxonomy.json](data/taxonomy.json) | 6 个研究方向、11 个内容主题、10 类能力标签、材料与题干操作、138 个主题组 |
| [experiments.jsonl](data/experiments.jsonl) · [designs.jsonl](data/designs.jsonl) | 19 项实验的目的，以及逐题的条件、干扰机制、作用位置和对照组 |
| [pairs.jsonl](data/pairs.jsonl) | 599 对整题比较、36 对长短问共同终点比较。配对不增加题数 |
| [run.json](runs/qwen3.5-4b/run.json) | 模型、推理参数、提示模板及评分口径。开启思考，每题作答一次，输出上限 81,920 token，4 路并发 |
| [responses.jsonl](runs/qwen3.5-4b/responses.jsonl) | 最终回答文本、结构化回答、格式标记、结束原因和用量 |
| [scores.jsonl](runs/qwen3.5-4b/scores.jsonl) · [summary.json](runs/qwen3.5-4b/summary.json) | 逐题判分、理由、引文位置、共同终点判定及六类汇总 |

### 读取示例

在本目录下使用 Python 3.10 或更高版本。[读取模块](bridgeqa.py)只使用标准库。

```python
from bridgeqa import BANK, ROOT, by_id, load, make_input, make_messages

questions = by_id(BANK / "questions.jsonl")
texts = by_id(BANK / "materials.jsonl", "text_id")
designs = by_id(BANK / "designs.jsonl")
refs = by_id(BANK / "references.jsonl")
folder = ROOT / "runs" / "qwen3.5-4b"
run = load(folder / "run.json")
answers = by_id(folder / "responses.jsonl")
scores = by_id(folder / "scores.jsonl")

key = "T240"
q = questions[key]
task = make_input(q, texts)
messages = make_messages(q, texts, run)
print(task["question"], [m["id"] for m in task["materials"]])
print(refs[key]["answer"], [p["claim"] for p in refs[key]["proof"]])
print(answers[key]["parsed"]["answer"], scores[key]["strict"])

group = designs[key]["contrast_set_id"]
for k, row in designs.items():
    if k in scores and group and row["contrast_set_id"] == group:
        print(k, row["condition"], scores[k]["answer_ok"], scores[k]["strict"])
```

`make_input` 返回题号、说明、题干、材料、回答规则和输出要求。`make_messages` 在本地拼出系统消息和用户消息，不发起请求。底本、分类、对照关系、参考答案和评分只用于研究分析。

### 校验

在装有 `jsonschema` 且支持 JSON Schema Draft 2020-12 的 Python 环境中运行 `python -B validate.py`。[校验程序](validate.py)核对结构、材料和证明引用、题目关系、逐题判定及统计结果。`schema.json` 中各类记录的 `kind` 对应 `$defs` 下的同名定义，模型题面使用 `$defs/input`。

每次运行可以只测题库中的一部分题。校验时，作答和评分须包含相同的非空题号集合，所有题号都须属于标准题库，汇总须与该次逐题评分一致。
