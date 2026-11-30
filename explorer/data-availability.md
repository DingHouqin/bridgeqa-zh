# 网页规划的数据依据

2026-11-30核对当前文件。本文件是[整体结构](structure-proposal.md)的事实与字段补充，不另设导航。当前题库新增95条“只问最终目标”出法，83条已有输入调整亲属称谓或作答要求；没有调用模型或改写历史原答。统计依据同日的[当前清单](../data/hongloumeng/manifest.json)，不能把编辑日期当作全部题目的原著事实或多跳有效性复审日期。

## 1. 唯一数据来源

| 当前文件 | 页面用途 |
| --- | --- |
| [输入](../data/hongloumeng/inputs.jsonl) | 问题、实际材料、要求；纯输入与清洁下载 |
| [参考](../data/hongloumeng/references.jsonl) | 答案、证明、来源、当前分类关联及审核范围 |
| [历史实测](../data/hongloumeng/model-results.jsonl) | 真实历史输入、完整原答、既有分数、运行和技术缺失 |
| [清单](../data/hongloumeng/manifest.json) | 数量、角色、标签分布、文件哈希与实验边界 |
| [分类目录](../data/hongloumeng/classification.md) | 人话解释、题组原因、基础题与附属记录入口 |
| [分类字典](../data/hongloumeng/taxonomy.json) | 10类任务、16种出题方式、138个题组 |
| [内容方向](../data/hongloumeng/directions.json) | 11个主内容方向及名称 |
| [格式合同](../data/hongloumeng/schema.json) | 输入、参考、历史实测的字段约束 |
| [别名映射](../data/hongloumeng/aliases.json) | 原题号定位当前记录，不恢复旧题库 |
| [原始来源](../data/hongloumeng/sources/)、[准备材料](../data/hongloumeng/runtime-materials/) | 来源与构题准备，不计入题量 |

页面只依据现行分类组织内容。历史批次、旧题号和旧角色用于出处追踪，不形成版本切换。

## 2. 当前数量及展示边界

| 口径 | 核对结果 | 设计含义 |
| --- | --- | --- |
| 输入与参考 | 各377条，case_id覆盖相同 | 全部可定位；不能称377道独立题 |
| 角色 | 基础题152、其他出法188、检查题13、拆分小题24 | 默认152基础题，附属225条按直接关联组织 |
| 题组 | 138＝127个单题组＋8个双题组＋3个三题组 | 合计152基础题；组数不是统计独立样本数 |
| 当前关联 | 225条非基础记录均有直接关联、可追到基础题，无循环 | 不保留旧稿中的未关联分支或缺关联计数 |
| 拆分小题 | 24条，全部来自同一道基础题，分属8个实际材料条件 | 每个条件各3条；不能把它们挂成基础题的同一套步骤 |
| 主内容 | 11方向覆盖377条；基础题与全部记录的分布见[主稿](structure-proposal.md#内容方向及准确数量) | 没有现存“未登记方向”分区 |
| 辅助内容 | 73条记录有辅助标签 | 可以交叉检索，不加到主方向计数 |
| 答案性质 | answerable 166、insufficient 30、null 181 | 与当前角色是不同维度；null不表示不可答 |
| 材料 | 2814次出现，单条0至129份，中位数3份 | 不等于独立来源片段、跳数或难度 |
| 字符量 | 单条材料合计中位数328，最大32000；33条至少10份材料，16条至少1万字符，8条至少2万字符 | 按原文字符串长度计算，供阅读量提示 |
| 无材料 | 10条 | 对应有意设置的不给材料检查，不当作加载失败 |
| 参考依据 | 334条有proof，115条有proof_witnesses，53条有proof_graph | 三者重叠，不能相加计题；不能将proof空等同于无依据 |
| 来源字段 | 2814份均有original、modern、chapter及已存字符范围；9份unit_id为空 | 不为缺少段号的来源补造定位；字段存在不等于内容已复审 |
| 审核记录 | 377条有review；新95条待独立复核 | 身份与范围不同，不能统一标为人工审核通过 |
| 历史运行 | 182个槽对应182个不同case_id；181完整、1技术缺失；195未运行 | 所有unified_format_retested为false，新95条均未运行 |
| 基础题运行覆盖 | 51完整、1技术缺失、100未运行 | 不能把93份其他出法的原答归到基础题自身 |
| 原件大小 | 输入约2.10MB、参考22.19MB、实测18.24MB，十进制 | 页面按用途加载，不将全部研究原件塞入首页 |

当前数据不含已删除的16条人为改名记录和3条王氏歧义相关记录；现行页面不提供这些记录的题面、对照或结果入口。本轮未扩大删除范围，原著真实人物间的相关查询继续保留。

## 3. 字段如何组织页面

### 清洁输入与参考

输入固定为case_id、instruction、question、materials、answer_policy、output_contract六字段。材料为id与text，按原顺序保留。当前instruction有307条为null，answer_policy有137条为null，output_contract有277条为null；不自动从参考或其他出法补写。新出法不继承原多问题的多目标输出合同。

参考的answer是数组，须同时读取answer_order_matters及annotations里的已存答案合同。证明依次读取proof、proof_witnesses、proof_graph、proof_requirements，展示各自真实含义。原文按当前case_id和材料id关联，不能补回删掉的可用证据。

### 现行组织关系

以下技术字段用于后续读取，不直接作为主要界面文字：

| 字段 | 用途与优先级 |
| --- | --- |
| direction、direction_label | 主内容，即“讲什么”；主方向互斥计数 |
| family.role | 当前角色：mother→基础题，variant→其他出法，diagnostic→检查题，independent_step→拆分小题 |
| family.parent_case_id | 直接关联；用于逐级目录，保留中间材料条件 |
| family.mother_id | 已统一的基础题标识；不当作浏览题组ID |
| annotations.organization.base_case_id | 每条记录归属的基础题，直接关联当前case_id |
| annotations.organization.group_id | 浏览题组，对应taxonomy.groups；可含不同目标的多道基础题 |
| annotations.organization.secondary_directions | 辅助内容；与主内容分开 |
| annotations.organization.task_types | “要做什么”，使用task_types中文字典，可多选 |
| annotations.organization.operation | 当前出题方式，使用operations中文字典 |
| annotations.organization.parent_relation | none、variant_of、diagnoses、step_of，对应无附属关系、其他出法、检查、拆分步骤 |
| annotations.organization.basis | 分类依据和审核边界 |
| annotations.question_revisions | 已有题面或answer_policy修改前的字段及前后输入哈希；用于核对历史作答实际绑定 |
| annotations.endpoint_variant | 最终目标出法的来源题、构造依据、材料不变及未实测状态 |
| family.condition、perturbation、edit_log | 实际条件与改变说明；用于区分同一种操作的多份记录 |
| family.annotations.hop_index、given_correct_upstream | 现存步骤序号、题目给出的前一步结果，不能误称模型上一题答对 |

annotations.organization_change.previous_family只用于整理溯源；family.annotations、annotations.role或origin中保留的旧角色也不能覆盖现行family.role与organization。当前有些基础题仍保留旧record_kind=variant的历史信息，因此不能按嵌套旧字段重新分类。

### 任务字典

信息查找与串联、人物身份辨认、亲属关系推导、比较与异同判断、集合列举与筛选、计数与数值计算、时间顺序与对齐、条件判断与原因解释、消息来源与证据判断、诗文与语境解释。均来自[当前字典](../data/hongloumeng/taxonomy.json)，多标签数量不能相加当题数。

### 出题方式字典与当前记录数

| operation | 中文显示 | 当前记录 |
| --- | --- | ---: |
| base | 基础题 | 152 |
| targeted_noise | 加入易混淆材料 | 27 |
| unrelated_noise | 加入无关材料 | 10 |
| context | 补充上下文并重排 | 7 |
| noise_layout | 调整干扰长度、重复次数或材料位置 | 14 |
| delete_support | 删除关键支持 | 17 |
| delete_irrelevant | 删除无关材料 | 10 |
| delete_hint | 删除直接提示 | 1 |
| wording | 同义问法 | 5 |
| restatement | 同一问题的材料或回答要求调整 | 2 |
| no_material | 不给材料检查 | 10 |
| missing_identity | 缺少身份线索检查 | 1 |
| converse | 条件逆推检查 | 1 |
| converse_noise | 加入噪声的条件逆推检查 | 1 |
| step | 拆分步骤题 | 24 |
| endpoint_only | 只问最终目标 | 95 |

操作字典是标签，不是参考答案或已验证攻击效果。不能因为登记为“删除关键支持”就宣称所有题已完成必要性验证。

endpoint_only保留来源题的实际材料，删除显式中间子问，只提交一个最终目标。串联问题可用于比较有无中间提问时的表现；并列多问收束只说明减少回答目标，不自动证明必须多跳。新出法使用相应答案和证明，不继承原题的审核通过状态或历史评分。

## 4. 实际关联例子

读取[当前题组](../data/hongloumeng/taxonomy.json)和[输入](../data/hongloumeng/inputs.jsonl)、[参考](../data/hongloumeng/references.jsonl)。以下为G-HLM-V2-01-00“贾蓉祖辈的顺向与反向查找”的一部分：

| 记录 | 身份或条件 | 直接关联 |
| --- | --- | --- |
| HLM-V2-01-00 | 基础题：贾珍的爷爷 | 无 |
| q-83de9c2a1fc7 | 基础题：贾蓉的太爷爷 | 无 |
| q-0347e62ecce5 | 基础题：贾代化是谁的太爷爷 | 无 |
| q-39c5ae496f2f | 调整回答要求；baseline；1份661字符材料 | q-83de9c2a1fc7 |
| q-64fdefb56e85 | noise_4000_evidence_front；15份4000字符，依据在第1份 | q-39c5ae496f2f |
| q-3702a4d59ab2 | noise_4000_evidence_middle；15份4000字符，依据在第8份 | q-39c5ae496f2f |
| q-01172f4e0b3d | noise_4000_evidence_back；15份4000字符，依据在第15份 | q-39c5ae496f2f |

前三条是并列基础题，不能重新降为同一道题的其他出法。q-83de9c2a1fc7和q-39c5ae496f2f的材料文本相同，但材料ID、instruction、历史运行不同，不能合并。4000是全部材料字符数，不是额外噪声字符数。

| 材料条件 | “贾蓉的父亲是谁？” | “贾珍的父亲是谁？” | “贾敬的父亲是谁？” |
| --- | --- | --- | --- |
| 调整回答要求这一份 | q-b5ec3accd4a6 | q-7b783b52beb2 | q-edaa9eec053a |
| 4000字符，依据在前 | q-5372b343c7b9 | q-709be2431ae8 | q-f140a1aa32d9 |
| 4000字符，依据居中 | q-94f8acbfcf5a | q-fb7eda62e61b | q-f8faae874eab |
| 4000字符，依据在后 | q-b0c7bac8bf42 | q-17de1f66c76d | q-487b928e3c05 |

每一行的3道小题直接挂到左侧具体条件，各自材料与条件记录一致。表格只列4个条件，完整数据共有8个条件、24道小题。

其他可用例子：

- Q0ac46acceb3a：4份短材料，参考“迎春、算盘”，3条proof；未运行，answer_status未登记。
- q-end-1f11e2efa456：由上题派生，只问这位小姐认可的谜底，参考“算盘”；仍用原4份材料，未运行、待独立复核，不要求先提交姓名。
- HLM-V2-01-no-material：材料为空、参考不足，直接关联HLM-V2-01-00；不应显示文件丢失。
- Q1182b030a94341：直接关联Q8b97bb7fa8ca31，删除直接提示；proof为空但有已存证明见证与要求，原文不可补证。
- Qb0c4ca45e9cf34、q-7e434773f6da：仍在库的基础题，可用于展示人物混淆和错误拒答的历史判例。

## 5. 历史运行的当前范围

来源为[历史实测](../data/hongloumeng/model-results.jsonl)。以下统计是当前在库记录覆盖，不等于原历史实验全部成员或新统一评测。

| run_id | 当前槽／完整原答 | 评分阅读重点 |
| --- | ---: | --- |
| deletion-review-v2-20261022-locked-blind | 67／67 | 语义任务、答案状态、实际材料支持、引用 |
| graph_pilot_v20:selected-first-response | 18／18 | A/L/C；存在语义未决 |
| natural_goal_v21:selected-first-response | 16／16 | A/L/C |
| adversarial_axes_v23:selected-first-response | 46／46 | 历史步骤进度与终点字段；不适用和未决分别处理 |
| nested_relations_v24:selected-first-response | 8／7 | 当前原著人物题；独立步骤实验未运行 |
| graph-expansion-v26-deepseek-first-r2 | 15／15 | A/L/C及运行限制 |
| scenario-expansion-v12-primary-12 | 11／11 | 当前保留主运行11条，不能按run名误读为12 |
| scenario-expansion-v12-role-wording-followup | 1／1 | 独立补修，不伪装为前一组一次原始运行 |

完整原答中174份登记为deepseek-flash，7份为gpt-6-luna。名称表示历史记录，不推断当前服务版本、权重签名或等预算比较。

展示规则：

- original_input是实际历史输入；original_response是未经修复的原答；scores是当前展示的既有批准分数。evidence里的旧判词不可覆盖它。
- 所有unified_format_retested均为false；统一格式没有重新测试或重新判分。
- 亲属称谓或作答要求调整时，参考的question_revisions登记前后哈希；模型槽继续保留原unified_input_sha256、实际历史输入、原答和评分，不把旧分数重新绑定到新措辞。195条未运行包含95条本轮新增出法。
- 当前每条记录最多关联一个在库运行槽，后续页面仍按实际关联读取，不能用“每题只能有一次运行”固化数据模型。
- 历史协议及配置位于evidence.protocol、score_protocol、configuration、planned_configuration等不同位置；依据现有结构适配，不假设所有记录同一合同。
- Q004的L/C=U属于语义未决，已有完整原答；不能当技术缺失。
- q-b661af922134036d是唯一技术缺失，original_response为空；顶层model为gpt-6.1-luna，配置为gpt-6-luna。页面显示登记差异，不推定实际响应模型。
- 步骤组的历史pass标签表示该协议的步骤或终点评价，不按名称理解为五次重复采样成功率。嵌套关系组pass@1登记not_run，不算0分。
- 关系证据扩展组有15份完整原答，但存在一次输入的5次SDK传输重试；保留固定开发样本及协议偏离说明，不宣称零重试正式评测。
- 8组的任务、合同、角色和分母不同。总览仅合计作答覆盖，不建立跨协议总分。

## 6. 项目保留的外部参考

来源为[外部参考目录](../data/reference-benchmarks/README.md)、[70题合辑](../data/reference-benchmarks/NowMHBench/NowMHBench_试题预览_70.json)和[HotpotQA中文100题](../data/reference-benchmarks/NowMHBench/HotpotQA_hotpotqa_zh_sample_100.json)。

以下只说明项目中保留的参考文件，不是网页展示范围。这些资料不生成题例页面，不计入项目题量，也不进入题库 ZIP。

| 资料 | 源参考记录 | 项目文件中的内容及缺失 |
| --- | ---: | --- |
| MuSiQue | 10 | 问答、官方子问题；中文预览无上下文 |
| 2WikiMultiHopQA | 10 | 问答、官方类型；中文预览无材料 |
| WikiHop | 10 | 原有向查询、中文呈现、候选、答案；预览无支持文本 |
| ComplexWebQuestions | 10 | 问答、类型；未取得全套网页片段 |
| Bamboogle | 10 | 问答及备选答案；原表本身不附配套材料 |
| CLUTRR | 10 | 完整中英故事、有向查询、关系标签、官方链长和证明 |
| BeerQA | 10 | 公开问题预览，无答案及逐题跳数，不能全部称为多跳 |
| HotpotQA | 100 | 完整中文材料、答案、支持句、英文原样例和项目新增解说 |

70题合辑仅CLUTRR的10题包含中文故事；其他空材料按实际原因解释。170条是项目内参考预览记录，不计入377条项目记录，也不是代表性随机样本。

HotpotQA有992份材料、4118句；材料编号从1起、支持句索引从0起。本项目新增解说不是官方解说，翻译调用不属于解题实测，不能称全部句子已独立逐句语义审校。选样及处理依据见[70题说明](../docs/NowMHBench/NowMHBench_README.md)与[HotpotQA说明](../docs/NowMHBench/HotpotQA_README.md)。

## 7. 本轮核对与实现边界

本轮随题面编辑核对了记录、角色、标签、题组、直接关联、材料量、参考字段和运行状态；例题均来自现行输入及参考。新增95条出法的材料沿用来源题，答案收束到最终目标；现有亲属问法使用直接称谓，原著材料和历史模型原答仍保留真实内容。编辑整理及程序校验不等于全部事实、多跳必要性或正式测试集资格审核。

当前更新沿用已确认的[页面结构](structure-proposal.md)，不增加页面或层级。本批题库发布由[现有工作流](https://github.com/DingHouqin/bridgeqa-zh/actions/workflows/pages.yml)执行，实际状态以工作流为准。
