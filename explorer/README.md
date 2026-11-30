# 题库网页

当前网站保留四个阅读入口及一个直接下载题库的操作。2026-11-29版本已通过 [GitHub Pages](https://dinghouqin.github.io/bridgeqa-zh/) 发布；2026-11-30题库新增“只问最终目标”的95条出法，并调整现有亲属称谓。本稿已按377条当前记录更新；本批发布由[现有工作流](https://github.com/DingHouqin/bridgeqa-zh/actions/workflows/pages.yml)执行，实际状态以工作流为准。源码位于[web](web/index.html)，项目题目从[统一题库](../data/hongloumeng/README.md)构建；[外部参考原件](../data/reference-benchmarks/README.md)保留于项目中，不生成网页演示样例。发布配置与验证方式见[部署说明](deployment.md)。

## 构建与打开

仅需 Python 3.10 及以上，无第三方依赖。Codex 右侧终端如果位于工作区“认知智能”（提示符末尾为 `认知智能>`），运行：

```powershell
python -B .\bridgeqa-zh\explorer\build.py --serve --port 8772
```

如果已进入[项目根目录](../) `bridgeqa-zh`（提示符末尾为 `bridgeqa-zh>`），运行：

```powershell
python -B explorer/build.py --serve --port 8772
```

看到 `Preview: http://127.0.0.1:8772/` 表示启动成功，再打开[本地网页](http://127.0.0.1:8772/)。命令不会自动打开浏览器；运行期间终端持续占用是正常现象。保持终端运行，按 Ctrl+C 停止网页服务。只构建静态文件时，在项目根目录运行 `python -B explorer/build.py`；生成目录为 `explorer/dist/`，由[构建器](build.py)重建，不手工维护或当作另一套题库。

网页使用浏览器模块和按题读取的数据，需要通过 HTTP 打开，不能直接双击生成的 HTML。当前仅监听本机，不需要账号、模型密钥或外部 CDN。

## 当前实现

- 首页：真实完整短题、参考依据、11个内容方向、当前规模及历史判例。
- 题库：全部152道基础题、138个相关题组和377条记录；20条分页、问题及材料搜索、内容/任务/运行状态/出法/角色筛选。附属记录命中时回到所属基础题并提供具体入口。188条其他出法包含95条“只问最终目标”，与其来源题共享实际材料，但使用各自问题和参考答案。
- 详情：完整问题、材料与参考同页对照；点击依据高亮对应材料；同组题、其他出法、检查题和对应条件的小题集中在一个关联区。支持长材料查找、原文、已存证明、答案要求和历史作答。
- 输入阅读与下载：独立题面只请求六字段输入；当前输入、参考、模型记录及全量资料均可下载。不会从基础题借用材料、答案或历史运行。
- 返回与分享：题号和筛选保存在地址中，详情可返回原列表条件；英文、数字和原始输出统一使用 Times New Roman。

- 相关题组与两题对照：并列保留不同查询目标；材料按全文或唯一来源区间建立可靠对应，显示文本改变、顺序变化及未自动配对。各侧参考与历史原答分别展开。
- 模型实测：8组真实运行，各组范围与指标单列；可筛选并进入单题历史输入、完整原答、批准判分及审核理由。181份完整作答、1个技术缺失和195条未运行分别保留，其中基础题仍有100条未运行，不合成跨协议总分。题面调整不改变当时的实际输入、原答或评分；新增出法均未实测。
- 方法与评分：构题流程、组织方式、资料边界、质量检查和分层评分；逐步评价与同题重复采样分开解释，并可阅读原有说明文档。
- 下载题库：导航中的单一入口直接下载 ZIP，不再设置“参考与下载”页面。包内含当前题库的8份原件及阅读说明，包含题面、参考答案、历史作答、schema、清单与分类字典；原件保持源字节。方法页仍可打开8份相关说明文档。
- 筛选下载：下载全部命中记录，不限当前页；基础题视图默认不包含附属记录，勾选后按当前关联扩展。输入保持六字段，筛选说明另存；参考与历史记录明确标记答案侧信息。

可从[首页](http://127.0.0.1:8772/#/)、[模型实测](http://127.0.0.1:8772/#/models)、[方法与评分](http://127.0.0.1:8772/#/methods)进入；[下载题库](http://127.0.0.1:8772/data/downloads/bridgeqa-hongloumeng.zip)直接取得完整 ZIP。样例对照见[玫瑰露题](http://127.0.0.1:8772/#/compare?left=Q8b97bb7fa8ca31&right=Q1182b030a94341)。所有链接需要本地服务运行。

## 验证与维护

```powershell
python -B -m unittest discover -s explorer/tests -p "test_*.py"
node --test explorer/tests/library.test.mjs explorer/tests/detail.test.mjs explorer/tests/compare.test.mjs explorer/tests/models.test.mjs explorer/tests/downloads.test.mjs
python -B src/hongloumeng.py
```

[数据构建测试](tests/test_build.py)校验原始哈希、全部关联、记录规模和输入隔离；[补充数据测试](tests/test_supplement.py)核对运行、题库 ZIP 原字节、方法文档及分类目录的题目跳转。[列表测试](tests/library.test.mjs)、[详情测试](tests/detail.test.mjs)、[对照测试](tests/compare.test.mjs)、[实测测试](tests/models.test.mjs)和[文档与下载测试](tests/downloads.test.mjs)覆盖数量、状态、历史输入、可靠配对、安全文档链接及导出范围。构建阶段拒绝缺失或哈希不符的题库来源，原文件下载保持源字节。

已确认的[网页结构与页面内容](structure-proposal.md)记录页面职责；[视觉样稿说明](mockups/README.md)记录已确认设计。详情以当前双栏实现为准。没有增加在线调用模型、在线作答、自动判分或账号功能。

| 配套文档 | 用途 |
| --- | --- |
| [交互与状态细则](detail-design.md) | 搜索计数、记录切换、参考与原文、关联对照、历史作答和下载规则 |
| [数据依据与可用内容](data-availability.md) | 当前377条记录、分类字段、真实关联例子、历史运行与项目保留的外部参考 |

唯一项目数据来自[统一红楼梦题库](../data/hongloumeng/README.md)。[外部参考入口](../data/reference-benchmarks/README.md)仅用于项目资料查阅，网页不读取或展示外部题例。旧批次和旧角色只用于溯源，不恢复并列题库，也不用旧关系组织当前页面。

后续题库更新后重新运行构建器即可。统计、题组及运行状态来自源文件，不写死在网页中；格式整理不代表重测、重新判分或完整事实复审。
