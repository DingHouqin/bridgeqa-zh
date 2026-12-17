# BridgeQA-ZH 术语

[使用说明](README.md) · [分类字典](data/taxonomy.json) · [数据结构](schema.json)

## 题目和材料

| 字段 | 含义 |
|---|---|
| `case_id` | 一份独立作答的输入。相同题干搭配不同材料可构成不同输入。 |
| `role` | `mother` 为母题，`variant` 为变体，`independent_step` 为独立步骤题，`diagnostic` 为诊断题。 |
| `base_case_id` | 关联母题。母题指向自身。 |
| `parent_case_id` | 与该题直接关联的上一级题。母题此项为空。 |
| `group_id` | 归在一起供浏览的同主题母题组。 |
| `material_id` | 题内引文编号，在该题范围内查找。不同题中的 `BH01` 可能使用不同正文。 |
| `text_id` | 唯一标识一段完整的题面正文。题目按 `materials` 数组顺序呈现各段正文。 |
| `passage_id` | 对应的文学底本。改名、改动事实或加入夹页的材料可共享同一底本。 |

## 实验与分类

`area_id` 给出主要研究方向。`direction` 和 `secondary_directions` 表示题目涉及的内容主题。`task_types` 表示解题需要的能力，一题可同时考察身份辨认和亲属关系推导。

`experiment_id` 关联实验目的。`operation` 表示题干或材料的操作，`condition` 区分实验条件，`mechanism` 与 `location` 说明干扰如何起作用、出现在哪里。事实对照中的 `changes` 列出实验条件之间的文字差异，`insertions` 标记补充情境在正文中的位置。

`contrast_set_id` 把围绕同一问题设计的条件归组。需要逐对比较时，按 `pairs.jsonl` 的左右题号取数。`whole` 比较整题，`endpoint` 只比较长问与短问共同要求的最终结论。每个请求独立，模型看不到其他请求中的题面或作答。

## 可答状态

| `answer_status` | 判断依据 |
|---|---|
| `answerable` | 提问所要求的结论能由当前材料确定，答案可以有多个组成部分。 |
| `insufficient` | 所问对象或事件明确，但缺少决定结论的必要条件。 |
| `ambiguous` | 题意允许多个有根据的指向，且各自导出不同结论。 |
| `conflict` | 同一事实存在同等有效、无法同时成立的记载。 |

例如 T740 问能否将现有画笔数和清单数的差额当作新购数。材料写明先从旧画具中挑选，再列单补买，足以确定“不能”。若直接询问实际买了几支，则缺少数量依据。

## 证明与评分

- `answer` 存放参考结论。`answer_order_matters` 为真时按顺序判断，为空时不额外设定顺序要求。
- `proof` 逐条列出主张与支持材料。`evidence` 提供可定位的摘句。`routes` 表达完整推理路径，`facts`、`graph` 和 `query` 用于表示关系查询。判断材料不足时，能确定的部分事实仍有研究价值。
- `raw_final` 是模型最终回答文本，`parsed` 是用于评审的结构化结果。`format_flags` 描述输出格式特点。输出被截断时，缺失的简述或引文可为空。未返回最终答案时，`parsed` 为空。
- `answer_ok` 判断内容，`status_ok` 检查回答状态是否在 `accepted_statuses` 内，`support_ok` 判断引文语义能否支持答案，`located` 判断引用能否在指定材料中定位。四项同时成立时 `strict` 为真。未判题四项及严格分均为空。
- `citations` 按模型引文顺序排列。`exact` 表示连续原文匹配，`layout` 表示允许排版差异后定位。`spans` 按 Unicode 字符从 0 计数，包含起点、不含终点。`endpoint` 保存共同终点得分，`forced` 标识无据强答。
