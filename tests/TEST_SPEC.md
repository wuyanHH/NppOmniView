# NppOmniView 自动化测试与质量规范 (TEST_SPEC.md)

本文档记录 NppOmniView 插件的自动化回归测试架构、完整测试样本矩阵与质量门禁规范。

## 1. 测试执行与门禁

- **测试脚本**：[`tests/run_tests.ps1`](run_tests.ps1)
- **运行环境**：Windows PowerShell / PowerShell 7+、.NET Framework 4.8、已编译的 `src/NppOmniView/bin/Release/net48/NppOmniView.dll`
- **常用命令**：
  ```powershell
  # 独立运行全部单元测试 (249 项断言)
  powershell -ExecutionPolicy Bypass -File .\tests\run_tests.ps1

  # 全自动构建、PE 导出注入、测试并打包部署
  powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1 -DeployToNpp
  ```
- **门禁规则**：任一断言失败（`testsFailed > 0`）即以 Exit Code 1 终止打包流程。

## 2. 测试样本集索引 (`tests/samples/`)

当前 `tests/samples/` 共提供 **25 个** 样本文件（外加 `assets/` 子目录 2 个本地图片资源），覆盖全部富格式视图、Mermaid 7 种图表、CSV 多分隔符、代码/配置/纯文本静默视图：

| 样本文件 | 类别 | 核心覆盖点 |
| :--- | :--- | :--- |
| [`sample.md`](samples/sample.md) | Markdown | GFM、GitHub 5 色警告块、任务列表、TOC 锚点平滑跳转、KaTeX 公式、多语言代码块、本地图片灯箱 |
| [`sample.json`](samples/sample.json) | JSON | 深层嵌套对象/数组、科学计数法、UTF-8 中文、转义字符、空值、布尔值、动态类型徽章 |
| [`sample.yaml`](samples/sample.yaml) | YAML | 标量、多行块（`\|` / `>`）、锚点别名引用、注释保留、类型徽章 |
| [`sample.html`](samples/sample.html) | HTML | 1080p 默认视口、720p/2K/4K/自定义分辨率、手机外框、横竖屏切换、`designMode` 编辑 |
| [`sample.xml`](samples/sample.xml) | XML | Tree / Grid / JSON 三视图、属性胶囊、注释/CDATA、XPath 面包屑与格式化 |
| [`sample.svg`](samples/sample.svg) | SVG | 渐变/滤镜/路径/文字、无损缩放、调色盘、双击文本编辑浮层、形状检视器 |
| [`sample.csv`](samples/sample.csv) | CSV (逗号) | 前导零工号、字段内逗号、转义双引号、数值右对齐、排序筛选、增删行 |
| [`sample.tsv`](samples/sample.tsv) | TSV (制表符) | 制表符保留、列宽对齐与单元格编辑 |
| [`sample_pipe.csv`](samples/sample_pipe.csv) | CSV (竖线 `\|`) | 竖线分隔符自动探测与转逗号 CSV |
| [`sample_semicolon.csv`](samples/sample_semicolon.csv) | CSV (分号 `;`) | 分号分隔符自动探测与转换 |
| [`sample.mmd`](samples/sample.mmd) | Mermaid Flowchart | 现代流程图、窗口自适应缩放、比例标签、节点编辑 |
| [`sample_sequence.mmd`](samples/sample_sequence.mmd) | Mermaid Sequence | 时序图 `sequenceDiagram` |
| [`sample_class.mmd`](samples/sample_class.mmd) | Mermaid Class | 类图 `classDiagram` |
| [`sample_er.mmd`](samples/sample_er.mmd) | Mermaid ER | 实体关系图 `erDiagram` |
| [`sample_state.mmd`](samples/sample_state.mmd) | Mermaid State | 状态图 `stateDiagram-v2` |
| [`sample_pie.mmd`](samples/sample_pie.mmd) | Mermaid Pie | 饼图 `pie showData` |
| [`sample_git.mmd`](samples/sample_git.mmd) | Mermaid GitGraph | 分支提交图 `gitGraph` |
| [`sample.ps1`](samples/sample.ps1) | Code (PowerShell) | 静默代码视图、Cmdlet/哈希表及内嵌 `<svg>` 转义防执行 |
| [`sample.py`](samples/sample.py) | Code (Python) | 静默代码视图、`.py` 语言识别 |
| [`sample.cs`](samples/sample.cs) | Code (C#) | 静默代码视图、`.cs` 语言识别 |
| [`sample.sql`](samples/sample.sql) | Code (SQL) | 静默代码视图、`.sql` 语言识别 |
| [`sample.sh`](samples/sample.sh) | Code (Bash) | 静默代码视图、`.sh` 语言识别 |
| [`sample.bat`](samples/sample.bat) | Code (Batch) | 静默代码视图、`.bat` 语言识别 |
| [`sample.ini`](samples/sample.ini) | Config (INI) | 多节区配置、注释、URL/布尔/数值项、静默模式与自动收折 |
| [`sample.txt`](samples/sample.txt) | Unknown (纯文本) | 无特征纯文本识别为「纯文本 (未识别)」并触发自动收折 |

## 3. 核心测试分组与断言概览（共 249 项）

- **JSON / YAML / XML**：空结构美化、嵌套转 CSV/Markdown、容错捕获、单行粘性工具栏、类型徽章切换、XML Tree/Grid/JSON 三视图与 XPath 导航、双击行内编辑。
- **CSV / TSV / DSV**：前导零保留、跨区域浮点解析、多行单元格转 `<br>`、列宽对齐幂等性、任意分隔符探测与转换模态弹窗、单元格编辑、增删行。
- **Markdown / KaTeX / 同步滚动**：GFM 与 5 色警告块、代码块高亮/软换行/缩进切换、TOC 锚点平滑跳转、SVG Data URI 归一化、OmniGallery 图片灯箱、KaTeX 多行公式保护与 `onload` 守卫、`pragma-line-*` 双向同步滚动与 `SafeStorage` 代理。
- **SVG / Mermaid / HTML**：格式自动嗅探、Pretty-Print、调色盘共享架构、自适应缩放与比例徽标、Mermaid 7 种图表类型识别、防闪烁骨架屏、HTML 多分辨率/手机外框/横竖屏。
- **静默模式与宿主机回归**：纯文本/代码文件轻量静默视图（已移除旧 `*ScriptAnalyzer`/`*ConfigAnalyzer`）、`IsRichViewDocument` 自动收折判定、`NPPM_SETMENUITEMCHECK == 2064`（防止启动误弹「另存为」）、超大 Markdown（>2 MB）虚拟主机导航、菜单快捷键标注。
- **前端资源解耦与离线化（10 项新增）**：校验 `src/NppOmniView/Assets/omniview.css`、`omniview.js` 与 `vendor/` 下全部离线库（`highlight.min.js`、`github-dark.min.css`、`js-yaml.min.js`、`mermaid.min.js`、`katex.min.js`、`katex.min.css`）在盘，并验证 `useExternalAssets: true` 时引用 `https://omni.assets/` 且零 CDN 残留。

## 4. 发布前检查清单

- [ ] `node --check src/NppOmniView/Assets/omniview.js` 零报错。
- [ ] `powershell -ExecutionPolicy Bypass -File .\tests\run_tests.ps1` 全部 **249 项断言通过 (0 Failed)**。
- [ ] `powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1 -DeployToNpp` 构建、注入、测试与部署全部成功。
- [ ] 确认 `dist/NppOmniView/Assets/vendor/` 包含完整的 KaTeX `.woff2` 字体文件与离线 JS/CSS 库。
