# 更新日志 (Changelog)

本项目遵循 [Semantic Versioning (语义化版本 2.0.0)](https://semver.org/lang/zh-CN/) 规范。

---

## [1.1.3] - 2026-12-19

### 🚀 架构解耦与完全离线化 (Split Assets & Offline Bundling)
- **前端资源从 C# 中彻底拆分**：将原本内嵌在 `HtmlTemplateBuilder.cs` 中的 CSS（3,545 行）与 JS（5,781 行）抽离为单一真源 `src/NppOmniView/Assets/omniview.css` 与 `omniview.js`，`HtmlTemplateBuilder.cs` 精简至约 1,200 行纯 C#。
- **第三方渲染库全量离线内置**（`src/NppOmniView/Assets/vendor/`）：
  - `highlight.js` 11.9.0（亮/暗主题 `github.min.css` / `github-dark.min.css`，自动跟随 Notepad++ 深浅色模式）
  - `js-yaml` 4.1.0
  - `mermaid` 10.9.1
  - `katex` 0.16.11（含全部 20 个 `.woff2` 字体，已剔除 `.woff`/`.ttf` 回退避免 WebView2 控制台 404）
- **双模式加载与缓存**：运行时通过 `https://omni.assets/` 虚拟主机映射直接加载本地静态资源并启用 WebView2 缓存；`BuildOmniViewHtml` 新增可选参数 `useExternalAssets`（默认 `false`），单元测试零破坏兼容。
- **打包脚本同步更新**：`NppOmniView.csproj` 自动拷贝 `Assets/**/*` 至输出目录，`pack_for_agent.ps1` 自动将 `Assets/` 同步打包至 `dist/NppOmniView/Assets/`。

### ✨ 体验与交互优化 (UX & In-Place Editing Polish)
- **Mermaid 全 7 种图表支持双击就地编辑**：补齐 `sequenceDiagram`、`classDiagram`、`erDiagram`、`stateDiagram-v2`、`pie`、`gitGraph` 与 `.edgeLabel` 的选择器覆盖，升级为自适应视口钳制编辑卡片（`.svg-inline-editor-wrap`），并将全局正则替换改为单处精准替换，避免误伤同名节点 ID。
- **SVG 双击编辑浮层升级**：修复原定高 `<input>` 内容截断与越界问题，支持长文本/换行自动切换 `<textarea>`、视口边界自动钳制、`保存`/`取消` 按钮及 `&`/`<`/`>` XML 实体转义安全写回。
- **CSV 编辑模式优化**：加宽编辑态行号列并将垃圾桶删除按钮与行号改为左右并排（不再遮挡行号）；在表格 `<tfoot>` 底部新增全宽虚线「在末尾添加新行」按钮，点击后自动滚动并聚焦新行首格。
- **数据类型徽章状态动态展示**：JSON 与 YAML 下拉菜单中的「切换数据类型徽章」右侧标签由固定「显示」改为动态显示 `已显示` / `已隐藏`，并增加弱化态样式 `.is-off`。
- **消除切换预览时闪现旧画面**：新增 `window.prepareDocumentTransition()` 与 `.omni-global-loading.instant-cover`，在 `PreviewDockForm.cs` 切换文档/格式前 0 延迟覆盖与主题一致的过渡遮罩，渲染完成后平滑淡出。

### ⚡ 性能、安全与稳定性 (Performance, Security & Cleanup)
- **移除冗余死代码**：删除 6 个已弃用的 `*ScriptAnalyzer` / `*ConfigAnalyzer` 文件（共 1,876 行）及相关死 CSS/JS 控制器，保留轻量零开销代码/纯文本静默视图。
- **安全与内存管理**：`PreviewDockForm.cs` 新增 `IsPathWithinDirectory` 防御 `../` 路径穿越并在异常路径安全释放 `FileStream`；`Main.cs` 在 `NPPN_SHUTDOWN` 时完整释放全部 5 处 `Marshal.AllocHGlobal` 非托管内存。
- **热路径性能优化**：`MarkdownMathProcessor.cs` 与 `MultiFormatDetector.cs` 预编译正则并消除逐项/大数组分配；`BufferReader.cs` 复用 `[ThreadStatic] StringBuilder` 并跳过未保存标签页的 `File.Exists` 检查；前端 `DOMContentLoaded` 改为按 `fmt-*` 类名按需初始化，HTML `resize` 监听新增格式守卫与 60ms 防抖。

### 🧪 文档与测试套件升级 (Docs & Tests)
- 全面更新 `README.md`、`AI_AGENT_SPEC.md`、`CONTRIBUTING.md`、`tests/TEST_SPEC.md`，对齐当前解耦离线架构与 **249 项** 测试断言。
- 扩充 `tests/samples/` 至 **25 个** 样本文件：充实 `sample.ini`，新增 `sample.bat`、`sample.txt`、`sample_er.mmd`、`sample_state.mmd`、`sample_pie.mmd`、`sample_git.mmd`，并修复 `sample_semicolon.csv` 被误存为逗号分隔的问题。
- 更新 `tests/run_tests.ps1`：同步 `Test Math-6` 带守卫的 KaTeX `onload` 断言，将 10 条离线资源与 `useExternalAssets=true` 回归测试移至汇总前执行。

## [1.1.2] - 2026-10-21

### 💎 Shell / SQL / Python 脚本大纲体验重构与排版提升 (Script Outline Polish & Redesign)

- **默认初次呈现即自动阶梯缩进（从根源终结平齐文本）**：
  - 在富代码块初始化渲染内核中，针对 JSON（包括标准完整 JSON 和配置片段）新增默认智能预格式化机制；
  - 无论源文档中的代码原本是平齐的、缺少缩进的、还是带有杂乱前缀的，页面打开初次呈现的一瞬间自动排版为标准的阶梯层级缩进（2 空格 / 4 空格），无需任何人工点击；
  - 顶栏保留【美化】按钮与【缩进】切换开关，支持按需动态重排。
- **彻底消除目录索引 (TOC) 的“两个圈圈”重叠缺陷**：
  - 彻底拔除针对锚点链接滥用的 `::before` 灰色伪圆圈，杜绝与 HTML 列表原生 `list-style-type`（`•` / `◦`）重叠产生“双圈圈”的视觉缺陷；
  - 优化全局列表与目录项层级行高、间距，使其呈现极为干净清爽的专业技术文档质感。
- **Markdown 图片体系与 URL 外链样式工业级升级**：
  - **工业级图片样式全覆盖**：为 `.md-body img` 注入自适应最大宽度限制、精致微圆角（8px）、自适应柔和边框与悬浮投影光晕动效，支持图片独占居中排版与 `<figure>` / `<figcaption>` 图题注样式；
  - **外链视觉引导增强**：为外部 Web 链接（`http://` / `https://`）引入轻量右上角外链指示箭头（`↗`），并自动排除图片链接；
  - **深度扩充 `sample.md` 示例文档**：新增第 7 章《丰富多媒体、图片引用与超链接体系》，完整囊括网络高清图、本地相对路径配图、Base64 / SVG 矢量内联图、图片交互徽章、以及全品类 URL 链接测试矩阵。
- **内置 OmniGallery 全屏画廊灯箱交互模态框**：
  - 点击 Markdown 中任意普通图片即刻弹出交互式沉浸灯箱画廊；
  - 完整支持鼠标滚轮放大/缩小、按住鼠标平移拖拽 (Pan)、顶部缩放比指示与 1:1 / 自适应模式切换；
  - 支持键盘 `Esc` 一键关闭、方向键快速切换图库前后图片；
  - 对本身嵌套了超链接的图片智能识别并保留原生点击跳转逻辑，杜绝劫持。
- **本地资源物理路径智能解析与沙箱代理**：
  - 动态嗅探当前活跃编辑文档的所在物理磁盘目录，自动将相对路径安全映射并注入 `baseHref`；
  - 支持本地绝对物理路径安全规范化与虚拟代理转发，彻底解决本地 Markdown 引用本地图片跨域或 404 无法呈现的问题。
- **代码块前导统一缩进自动剥离 (Auto-Dedent) 与强化智能【美化】按钮**：
  - **恢复并升级代码块【美化】控制器**：代码块 Header 恢复常驻高质感【美化】按钮，支持根据当前缩进（2 空格 / 4 空格）一键执行语法级标准阶梯缩进排版；
  - **深度强化片段 JSON 解析与美化算法**：完美兼容无顶层 `{}` 包裹的键值对片段，自动剔除外层辅助包裹层并消除首层多余缩进，使顶层 Key 严格贴左（0 缩进），嵌套子对象严格层级递进（2 空格、4 空格、6 空格）；
  - **引入公共前导缩进自动消除算法 (`dedentCode`)**：自动识别并剥离代码块所有非空行的最长公共前缀空白（支持 2 空格、3 空格、4 空格或制表符等任何统一缩进），消除代码整体靠右偏置的问题；
  - **100% 保持内部相对层级**：如用户示例中的 JSON 片段，顶层属性自动贴齐代码块左边缘（0 缩进），子属性缩进完整保留；复制、行号和语法高亮均基于去缩进后的规范代码。
- **移除冗余的只读源码视图与无效切换按钮**：
  - 左侧 Notepad++ 原生编辑器本身即为完备的源码编辑空间，侧边栏全面精简掉多余的重复只读代码面板与顶部失效的分段切换按钮；
  - 聚焦纯粹的代码结构大纲导航与对象资产清单，降低 DOM 消耗与内存占用。
- **修复工具栏顶部遮挡问题**：
  - 修复固定双层工具栏（`82px` 高度）导致的卡片顶部被截断遮挡缺陷，将容器顶部内边距扩展至 `86px`；
  - Hero 概览卡片顶部与工具栏之间具备舒适呼吸间距，标题与指标标签 100% 完整可见。
- **大纲卡片系统工业级现代高颜值重构**：
  - 全新设计 `.sql-item-card` 通用条目网格系统，采用现代微圆角、自适应柔和边框与悬浮上浮微动效（`translateY(-1.5px)`）；
  - 引入不同类型的专属配色徽章体系（函数 `FUNC`、表 `TABLE`、视图 `VIEW`、过程 `PROC`、查询 `QUERY`、分段 `SECTION`、依赖 `SOURCE` 等）；
  - 名称采用等宽代码字体显示，右侧附带精致行号胶囊（`第 X 行 →`），并完整适配暗黑模式（Dark Mode）。
- **完善实时搜索与精准双向行定位**：
  - 补齐大纲实时过滤搜索能力（`filterShellItems`、`filterSqlItems`、`filterPySymbols`）；
  - 点击任意大纲卡片即可平滑驱动 Notepad++ 编辑区光标跳转至对应代码行并聚焦。
- **Notepad++ 菜单交互与快捷键提示直观升级**：
  - 菜单栏命令项增加直观的快捷键后缀说明（如 `打开/关闭实时预览 (Ctrl+Alt+P)` 与 `格式化当前文档 (Ctrl+Alt+F)`），提升使用可发现性与操作直觉。
- **自动化测试断言全绿扩展至 272 项**：
  - 自动化回归测试用例新增覆盖 OmniGallery 灯箱、本地资源虚拟映射与 `baseHref` 同步、代码缩进自动消除以及快捷键提示，总断言达 272 项且 100% 绿色通行。

---

## [1.1.1] - 2026-10-20

### 🛠️ 视口同步与 HTML 自由缩放全景修复 (Scroll Sync & Viewport Scaling Fixes)

- **Markdown 双向同步滚动重大修复**：
  - 深度排查并修复 Scintilla `SCN_UPDATEUI` 通知中仅监听水平滚动标志（`0x08`）而遗漏垂直滚动标志（`SC_UPDATE_V_SCROLL = 0x04`）的核心缺陷；
  - 现在不论是通过鼠标滚轮滚动、拖拽垂直滚动条还是键盘光标上下翻页，均可毫秒级实时驱动预览窗口精准同步滚动；
  - 增强 Markdown 锚点末尾插值机制，当滚动至文档最后几行时自动平滑衔接至页面最底部。
- **HTML 格式 1:1 原尺寸内容截断修复**：
  - 彻底拔除 Flexbox 居中容器中经典的负坐标溢出截断陷阱（Flexbox Center Overflow Trap）；
  - 当尺寸超出可用视口（如 1:1 模式或高倍率放大）时自动应用 `flex-start` 与左上贴齐对齐策略，确保滚动条从 `(0, 0)` 开始，页面左侧与顶部 100% 完整可见，支持向右向下完整自由滚动浏览。
- **HTML 显示比例自由调整升级**：
  - 突破原有的“等比适应”与“1:1”二选一限制，全新引入自由显示比例控制器；
  - 新增放大（`+`）、缩小（`-`）步进微调按钮以及自由显示比例预设下拉菜单（25%、33%、50%、75%、100%、125%、150%、200%）；
  - 支持 `Ctrl + 鼠标滚轮` 自由平滑缩放，并保留“等比自适应”与“1:1 原尺寸”一键切换能力；
  - 缩放指示徽章（`html-zoom-tag`）支持点击快速循环切换常用显示比例。

---

## [1.1.0] - 2026-10-20

### 🚀 脚本智能分析与可视化架构全面跃升 (Script Intelligence & Outline Enhancements)

本次发布带来了全方位的新格式与多脚本语言语法分析矩阵、Markdown 数学公式深度增强、双向平滑行对齐同步及更高等级的工业级工程防御与测试覆盖。

#### 1. 新增脚本语言结构大纲与智能工作台 (Script Outline Analyzers)
- **Python 大纲分析 (`PythonScriptAnalyzer`)**：
  - 深度解析 Python 脚本中的顶层类、派生类、成员方法与独立函数；
  - 自动提取类继承关系与函数签名，侧边栏集成符号列表，支持一键点击定位到代码行。
- **SQL 架构分析 (`SqlScriptAnalyzer`)**：
  - 智能嗅探检测 MySQL、PostgreSQL、SQL Server、Oracle 等常用方言；
  - 提取数据表定义 (`CREATE TABLE`)、视图与 DDL/DML 结构，支持关键字实时检索与表级跳转。
- **Shell / Bash 分析 (`ShellScriptAnalyzer`)**：
  - 精准提取 Shebang (`#!/bin/bash` 等) 与脚本执行模式；
  - 检测 `set -euo pipefail` 严格防御模式，提取函数定义与核心脚本流程大纲。
- **Batch / CMD 脚本分析 (`BatchScriptAnalyzer`)**：
  - 提取批处理脚本中的所有跳转标签 (`:label`) 与行内说明；
  - 识别 `@echo off`、`chcp 65001`、`setlocal enabledelayedexpansion` 等环境初始化指令；
  - 内置关键危险指令（如 `del /f /q`）安全提示预警。
- **INI 配置文件网格矩阵 (`IniConfigAnalyzer`)**：
  - 解析配置节 (`[Section]`) 与键值对，提供可视化分节表格视图与实时检索过滤。

#### 2. Markdown 数学公式 (KaTeX) 高保真深度解析
- **公式块与行内公式全景支持**：完美支持多行方程对齐、分段函数、矩阵运算等复杂 LaTeX 数学公式块；
- **代码块语法隔离**：在包含公式符号（如 `$`）的代码块 (` ``` `) 内进行严密隔离，坚决避免代码被误转义破坏；
- **动态离线注入与 Hook**：提供 `window.renderMathBlocks` 与 KaTeX 页面挂载生命周期钩子，确保大文档加载时公式渲染零错乱。

#### 3. 双向高精度行对齐平滑同步 (Bi-Directional Precise Scroll Sync)
- **Scintilla 物理行号锚点**：自动基于行注入 `pragma-line` 物理行号锚点并进行视口平滑插值，彻底解决长图文预览与编辑器行错位的问题；
- **反向同步通道 (`SYNC_SCROLL_TO_NPP`)**：在网页预览区平滑滚动时，可驱动 Notepad++ 编辑器窗口进行精准视口协同；
- **原生行跳转增强**：`BufferReader` 提供 `ScrollToDocumentLine` 接口直接调用 Scintilla 原生消息，实现毫秒级平滑定位。

#### 4. XML 交互矩阵三模合一与沙箱防御
- **三模态工作台**：支持交互式可折叠 DOM 树 (Tree)、实体数据网格 (Grid)、XML 转 JSON (JSON) 三种视图自由无缝切换；
- **实时 XPath 面包屑**：悬浮展示当前层级的完整 XPath 路径并支持一键单击复制；
- **WebView2 安全沙箱防护**：注入 `SafeStorage` 代理，彻底消除在特殊受限环境下由于 `localStorage` 访问限制引发的 `SecurityError`；
- **就地编辑遮罩保护**：增加带防抖时间锁的时序守卫，防止快速点击导致就地编辑器意外收起或状态竞争。

#### 5. 质量工程与回归测试
- **自动化测试断言扩充**：测试套件新增对各脚本分析器、KaTeX 公式保护、双向滚动协议、INI 解析等全项覆盖，回归测试断言从 197 项提升至 **252 项**，100% 通过验证。

---

## [1.0.0] - 2026-10-17

### 🎉 首次正式开源发布 (Initial Official Open-Source Release)

**NppOmniView (全能视图)** 是专为 **Notepad++ (x64)** 打造的工业级、多格式实时渲染预览与双向就地编辑插件。底层深度集成 **Microsoft Edge WebView2 (Chromium)** 高性能渲染引擎，辅以纯 C# 原生 Scintilla 内存桥接与 PE 导出表注入，实现 **0ms 击键即时反馈、双向无感撤销流、全格式所见即所得 (WYSIWYG) 与暗黑模式零闪烁融合**。

### ✨ 核心特性全景 (Core Features)

#### 1. 多格式实时渲染矩阵
- **Markdown**：深度支持 GitHub Flavored Markdown (GFM)、GitHub 5 色警告呼出块 (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`)、KaTeX 高保真数学公式渲染、Mermaid 原生图表以及平滑目录大纲导航。
- **JSON**：交互式可折叠语法树视图、数据类型胶囊标识 (`str`, `num`, `bool`, `arr`, `obj`)、键值双击就地编辑、单行粘性悬浮顶栏与语法校验。
- **CSV / TSV / DSV**：现代化电子表格网格、多分隔符智能自适应嗅探（逗号、制表符、分号、竖线等）、单元格双击行内就地修改、增删行与列等宽对齐。
- **SVG 矢量图**：无限视口平移与缩放 (Pan & Zoom)、统一调色盘背景切换、矢量形状检视器、复制 Data URI 与 2x 超清 PNG 导出。
- **YAML**：结构化层级配置树、数据类型胶囊、js-yaml 语法校验与规范 2 空格美化。
- **Mermaid 架构图**：独立 `.mmd` 架构图与时序图支持，1:1 抗锯齿矢量渲染、自适应视口、专用缩放徽标、调色盘与 2x PNG 导出。
- **HTML 视口**：1080p 超清默认沙箱、720p/2K/4K/全宽与自定义分辨率预设，真实移动端手机边框模拟与横竖屏一键旋转。
- **XML 交互树**：DOM 节点可折叠树形大纲、属性胶囊标识、节点与文本双击就地编辑、XPath 复制与标准规范格式化美化。
- **纯文本与源码智能休眠 (Zero-Overhead Policy)**：Notepad++ 原生编辑器已内置工业级极速代码语法高亮，全能视图坚决摒弃在侧边栏重复构建庞大 DOM 代码高亮镜像的做法，自动进入轻量休眠模式，实现零额外 CPU/内存开销；对于 PowerShell 专属提供 AST 结构大纲与帮助文档抽屉。

#### 2. 流体交互与视觉反馈 UX
- **0ms 击键即时反馈**：基于 Scintilla `SCN_MODIFIED`，在 280ms 防抖倒计时期间即时触发拟真毛玻璃雷达 HUD 光环与顶部流光进度条。
- **暗黑模式零白闪**：动态读取 Notepad++ 主题并实时同步 `WebView2.DefaultBackgroundColor`（深色 `#1e1e1e` 与浅色 `#ffffff`），彻底消除停靠面板伸缩及标签切换时的白屏闪烁。
- **双向就地编辑 (Bi-Directional In-Place Editing)**：预览窗口内双击即可就地改写，变更操作全量包装于 Notepad++ 原生 `SCI_BEGINUNDOACTION` / `SCI_ENDUNDOACTION` 事务堆栈，支持单步干净 `Ctrl+Z` 撤销。
- **全屏沉浸模式 (Zen Fullscreen)**：支持 `F11` / `Alt+Enter` 快速沉浸全屏，悬浮退出演示胶囊与自适应顶栏吸顶。

#### 3. 跨格式清洗与一键转换
- **JSON**：2 空格美化、单行压缩 (Minify)、一键转 CSV、一键转 Markdown 表格。
- **CSV**：列宽对齐、紧凑压缩、任意分隔符一键替换互转、一键转 JSON / Markdown 表格。
- **SVG**：XML 规范格式化、Data URI 提取、超清图片导出。
- **YAML**：规范美化、一键转 JSON / CSV。
- **Markdown**：一键导出为纯净 HTML 源码。

#### 4. 工程质量与自动化验证
- **自动化测试门禁**：内置 `tests/run_tests.ps1` 回归测试套件，全面覆盖 45 个核心大项、197 个断言，强制 100% 通过验证。
- **PE 导出表补丁**：配套开发基于 `dnlib` 的 `ExportPatcher.exe`，实现无损 x64 PE 导出表注入，完全符合 Notepad++ 官方二进制扩展协议。
