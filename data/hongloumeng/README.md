# 红楼梦统一题库

本目录是唯一维护的项目题库。采用最新题本的“问题—现代文材料—回答要求”结构，将可用历史题目、参考、来源、变体关系与实测证据统一到同一合同；不再按构建设计版本分目录维护。规模以[当前清单](manifest.json)为准。

## 使用入口

| 文件 | 用途 |
| --- | --- |
| [作答输入](inputs.jsonl) | 每行一个清洁输入；给模型时只提供这一行 |
| [参考答案与证据](references.jsonl) | 按case_id关联答案、出处、参考证明、母题关系与复核记录 |
| [历史实测](model-results.jsonl) | 完整原答、实际历史输入、既有判分与技术缺失；未在统一格式下重新测试 |
| [格式合同](schema.json) | 输入、参考、模型结果的可执行JSON Schema |
| [目录与哈希](manifest.json) | 记录数、角色、材料数、文件哈希与实验边界 |
| [原题号映射](aliases.json) | 来源标识到当前case_id的映射，不是并列旧题库 |
| [分类说明与逐题目录](classification.md) | 基础题、不同出法、检查题和步骤题的组织方式 |
| [分类字典与题组](taxonomy.json) | 任务类型、出题方式及相关基础题分组 |
| [方向标签](directions.json) | 11个内容方向，所有在库记录均已分类 |
| [原著及来源](sources/) | 原始书目、原文、来源定位与关系库资料 |
| [运行准备材料](runtime-materials/) | 红楼梦构题机制准备资料，不计作题目 |

## 一致的输入格式

每条输入均有且仅有六个字段：`case_id`、`instruction`、`question`、`materials`、`answer_policy`、`output_contract`。每段材料固定为`{id,text}`，保留实际编号、顺序和完整现代文。

未单列的instruction、answer_policy或output_contract为null，不从参考答案补写。output_contract保留原合同含义，允许对象、字符串或null。读取器不能把null写成字符串，也不能仅因题目无材料就删除诊断题。

## 参考与结果的读取

参考记录的顶层、材料、proof及family均有统一字段。答案为数组；有多种读法、数值类型或条件化答案时，还需读取annotations中保留的答案合同，不能仅比较显示文本。answer_status=null表示历史资料未单独登记，不表示不可答。

family区分基础题（mother）、不同出法（variant）、检查题（diagnostic）和拆分步骤（independent_step）。parent_case_id记录直接关联；annotations.organization记录基础题、题组、任务类型及出题方式。检查关系不等于历史构造来源。所有非基础题均可沿关联追到基础题，详见[分类说明](classification.md)。母题原题记录数不是跨来源严格去重的独立语义母题数，变体和诊断也不当作新母题。

proof提供已有的“陈述—材料”标注；没有该标注时可为空。已批准证明见证、结构和要求分别在proof_witnesses、proof_graph、proof_requirements。材料段数、proof长度和作者路径长度不自动等于严格跳数。

每段来源保留original、modern、字符范围和transformation。截取、删句、换名或反事实条件的现代文不一定与完整原文等义；原文仅供溯源，不能补回本题删去的支持。材料按case_id＋材料id关联。

历史实测保存真实请求输入与未经修复的原答。统一格式没有重新跑模型；模型成绩沿用当时协议，技术缺失与语义未决分别保留，不合成跨协议总分。origin/evidence中的旧路径是出处标签，必要证据已嵌入或保存在项目原始实验记录中，不要求继续维护旧题库目录。

## 校验与维护

运行[校验器](../../src/hongloumeng.py)：

```powershell
python -B src/hongloumeng.py
```

校验输入与参考覆盖、字段类型、材料全文、proof引用、父题与实测关联、输入绑定及清单哈希。后续新题直接遵守本合同，不再建立v编号题库。外部资料独立保存在[参考数据](../reference-benchmarks/README.md)，不计本题库数量。

清理范围及验证见[统一整理记录](../../workspace/unified-dataset-20261124/README.md)。本题库保留开发与协议验证材料的原有资格，不因统一格式而宣称正式保留测试集发布。

## 2026-11-30 问法更新

多问题补充‘只问最终目标’变体；亲属关系串改用明确称谓。新增题没有历史作答；改写题的旧结果只对应修改前的输入。校验器通过参考中的question_revisions重建旧输入，历史模型记录和原始请求保持原样。完整范围、逐题对照与例外见[问法更新记录](wording-update-20261130.md)。
