# 网页部署

沿用项目现有的 GitHub Pages 渠道，发布地址为 [BridgeQA](https://dinghouqin.github.io/bridgeqa-zh/)。发布由 [Pages 工作流](../.github/workflows/pages.yml)执行，可在 [GitHub Actions](https://github.com/DingHouqin/bridgeqa-zh/actions/workflows/pages.yml)查看进度与结果。

## 发布范围

工作流验证[统一题库](../data/hongloumeng/README.md)，执行当前[网页测试](tests/)，再运行[构建器](build.py)。上传范围仅为生成的静态网页，不发布整个项目目录。网站包含题面、参考答案、历史模型作答、九份方法与问法更新文档，以及导航中直接下载的完整题库 ZIP；不包含外部参考样例、历史网页设计或本地工作区。

当前源码、题库和对应说明提交到主分支后自动发布，也可以在工作流页面手动运行。发布成功以工作流的 deploy 任务成功及线上内容验证为准。构建无需第三方包；独立题库校验需要工作流中固定版本的 jsonschema，界面测试使用 Node.js 22。

## 更新与验证

1. 修改[网页源码](web/index.html)或[唯一题库](../data/hongloumeng/README.md)，按[本地验证说明](README.md#验证与维护)运行检查。
2. 将本次发布所需的变更提交并推送到主分支，保留远端已有审核记录；不要把本地工作区或与发布无关的文件一起提交。
3. 等待 [Pages 工作流](https://github.com/DingHouqin/bridgeqa-zh/actions/workflows/pages.yml)成功，检查[首页](https://dinghouqin.github.io/bridgeqa-zh/#/)、[题库](https://dinghouqin.github.io/bridgeqa-zh/#/library)、[模型实测](https://dinghouqin.github.io/bridgeqa-zh/#/models)和[题库下载](https://dinghouqin.github.io/bridgeqa-zh/data/downloads/bridgeqa-hongloumeng.zip)。
4. 对照线上构建信息与本地[清单](../data/hongloumeng/manifest.json)，核对记录数量、源文件哈希及 ZIP 哈希。发布不会重新运行模型或修改判分。

网页使用相对资源路径与哈希路由，支持项目子路径部署。源文件字节与清单哈希不符时构建会失败，应修复源文件或清单后重新发布。
