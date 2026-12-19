# NppOmniView (全能视图) - 现代全格式实时预览与双向就地编辑 Notepad++ 插件

[![Release](https://img.shields.io/badge/Release-v1.1.3-blue.svg)](CHANGELOG.md)
[![License](https://img.shields.io/badge/License-Apache%202.0-green.svg)](LICENSE)
[![Notepad++](https://img.shields.io/badge/Notepad%2B%2B-v8.x%20(x64)-brightgreen.svg)](https://notepad-plus-plus.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-blue.svg)](https://github.com/wuyanHH/NppOmniView)
[![Runtime](https://img.shields.io/badge/.NET%20Framework-4.8-purple.svg)](https://dotnet.microsoft.com/)
[![Engine](https://img.shields.io/badge/Engine-Microsoft%20Edge%20WebView2-blue.svg)](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)
[![Tests](https://img.shields.io/badge/Tests-249%20Assertions-success.svg)](tests/TEST_SPEC.md)

**NppOmniView** 是专为 **Notepad++ (x64)** 打造的多格式实时渲染预览与双向就地编辑插件。底层集成 **Microsoft Edge WebView2 (Chromium)** 渲染引擎，前端资源与第三方渲染库已**完全拆分并本地离线化**（`highlight.js`、`js-yaml`、`katex`、`mermaid`），辅以纯 C# 原生 Scintilla 内存桥接与 PE 导出表注入，实现 **离线可用、0ms 击键反馈、双向撤销事务保护与暗黑模式零闪烁**。

## 核心特性矩阵

| 格式 | 能力说明 |
| :--- | :--- |
| **Markdown** (`.md`) | GFM 规范、GitHub 5 色呼出块、KaTeX 公式、Mermaid 图表、交互式任务列表、TOC 锚点平滑跳转、代码块软换行/缩进切换与双向同步滚动 |
| **JSON** (`.json`) | 交互式可折叠语法树、动态类型徽章开关（`已显示` / `已隐藏`）、键值双击就地编辑、格式化/压缩与转 CSV/Markdown 表格 |
| **CSV / TSV / DSV** | 双向冻结行号与表头、排序/搜索筛选、自定义分隔符弹窗、双击单元格编辑、编辑模式行号旁无遮挡删除按钮与表尾快捷添加新行 |
| **SVG** (`.svg`) | 无损视口平移缩放、统一调色盘、自动钳制防裁切的文本双击编辑浮层、形状检视器、2x PNG 导出与 Data URI 复制 |
| **YAML** (`.yaml`) | 层级配置大纲树、动态类型徽章开关、`js-yaml` 校验、2 空格美化、节点双击编辑与转 JSON/CSV |
| **Mermaid** (`.mmd`) | 原生 1:1 矢量抗锯齿、自适应缩放与比例徽标、支持 flowchart/sequence/class/er/state/pie/gitGraph、节点双击编辑与 2x PNG 导出 |
| **HTML** (`.html`) | 默认 1080p 响应式沙箱、720p/2K/4K/全宽/自定义分辨率、手机拟真外框、横竖屏切换与 `designMode` 所见即所得编辑 |
| **XML** (`.xml`) | Tree / Grid / JSON 三视图切换、XPath 面包屑导航、节点/属性/注释/CDATA 双击编辑与 Pretty-Print 美化 |
| **代码 / 纯文本** | 智能轻量静默视图（避免冗余 DOM 镜像开销，把算力归还 Scintilla），支持顶部 **自动收折** 与 **指定预览** 强制切换 |

## 架构亮点

- **前端资源解耦与完全离线化**：`HtmlTemplateBuilder.cs` 已精简为纯 C# 模板调度层（~1,200 行）；样式与交互逻辑集中于 `src/NppOmniView/Assets/omniview.css` 与 `omniview.js`，并通过 `omni.assets` 虚拟主机启用 WebView2 本地缓存。所有第三方库（KaTeX 及 20 个 woff2 字体、Highlight.js 亮暗主题、js-yaml、Mermaid）均随包离线分发，内网/断网环境即开即用。
- **未保存缓冲区直接预览**：通过 `SCI_GETTEXT` 直接读取 Scintilla 内存缓冲区，无需落盘即可预览 `new 1` 等临时标签页；≥1.5 MB 大文档通过 `%LOCALAPPDATA%\NppOmniView\preview_cache` 双缓冲虚拟主机（`omni.preview`）绕过 `NavigateToString` 的 2 MB 限制。
- **0ms 击键反馈与零白闪**：监听 `SCN_MODIFIED` 即时激活顶栏进度条与呼吸脉冲点；WebView2 默认背景色动态同步 Notepad++ 深浅色主题，消除切换闪烁。
- **全格式撤销事务保护**：所有写回编辑器的操作均包裹在 `SCI_BEGINUNDOACTION` / `SCI_ENDUNDOACTION` 中，主编辑器按 `Ctrl+Z` 可单步撤销。
- **按格式初始化**：前端 `DOMContentLoaded` 仅初始化当前 `document.body.classList` 对应的单一视图控制器，减少无关格式开销。

## 常用快捷键

| 快捷键 | 功能说明 |
| :--- | :--- |
| **`Ctrl + Alt + P`** | 打开 / 关闭 NppOmniView 停靠面板 |
| **`Ctrl + Alt + F`** | 一键美化 / 格式化当前文档 |
| **`F11` / `Alt + Enter`** | 切换禅模式全屏预览 |
| **`F2`** | 进入 / 退出当前视口就地编辑模式 |
| **`Ctrl + S`** (编辑状态) | 保存就地编辑并写回 Notepad++ |
| **`Esc`** (编辑状态) | 取消当前编辑并恢复预览 |

## 项目目录结构

```text
NppOmniView/
├── assets/                          # 插件图标 (SVG, 16x16 BMP, 亮暗两套 ICO)
├── dist/NppOmniView/                # 发布构建目录 (DLL、依赖、Assets/ 与 samples/)
├── src/
│   ├── ExportPatcher/               # 基于 dnlib 的 PE 导出表无损注入工具
│   └── NppOmniView/
│       ├── Assets/                  # 解耦后的前端资源与离线依赖库
│       │   ├── omniview.css         # 统一主题与全部格式样式表
│       │   ├── omniview.js          # 按格式分发的交互控制器与就地编辑逻辑
│       │   └── vendor/              # 离线库: hljs / js-yaml / mermaid / katex (woff2)
│       ├── Core/
│       │   ├── BufferReader.cs          # Scintilla 内存读取、路径复用与滚动定位
│       │   ├── FormatProcessor.cs       # JSON/CSV/SVG/YAML/XML 格式化与转换引擎
│       │   ├── HtmlTemplateBuilder.cs   # 纯 C# 模板组装与 Assets 资源调度
│       │   ├── MarkdownMathProcessor.cs # KaTeX 数学公式保护与单遍还原处理器
│       │   ├── MultiFormatDetector.cs   # 预编译特征正则的多格式探测引擎
│       │   └── NppInterop.cs            # Notepad++ / Scintilla Win32 P/Invoke 互操作
│       ├── Forms/
│       │   └── PreviewDockForm.cs       # 停靠窗体、WebView2 虚拟主机映射与消息桥接
│       └── Main.cs                      # 插件入口、C 导出绑定与非托管内存清理
├── tests/
│   ├── run_tests.ps1                # 自动化单元与回归测试 (249 项断言)
│   ├── TEST_SPEC.md                 # 测试规范与样本索引
│   └── samples/                     # 覆盖全部 25 个格式与结构的测试样本集
├── pack_for_agent.ps1               # 一键编译、PE 注入、测试、打包与部署脚本
├── AI_AGENT_SPEC.md                 # 面向维护者的架构与实现规约
├── CONTRIBUTING.md                  # 贡献指南与提交规范
└── README.md                        # 项目总览与使用文档
```

## 构建与部署

### 环境要求
- Windows 10 / 11 (x64)
- Notepad++ x64 (推荐 v8.5+)
- .NET Framework 4.8 Developer Pack + .NET SDK (`dotnet` CLI)
- Microsoft Edge WebView2 Runtime

### 一键构建、测试与部署

```powershell
# 编译 + PE 注入 + 全量回归测试 + 打包至 dist/NppOmniView
powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1

# 附加参数可自动部署到 Notepad++ 插件目录 (需先关闭 Notepad++)
powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1 -DeployToNpp
```

### 手动部署清单
关闭 Notepad++ 后，将 `dist/NppOmniView/` 整体复制到 `<Notepad++>\plugins\NppOmniView\`，确保包含：
- `NppOmniView.dll`、`WebView2Loader.dll`、`Markdig.dll`、`Microsoft.Web.WebView2.*.dll` 及基础 `System.*.dll`
- `Assets/` 目录（含 `omniview.css`、`omniview.js` 与 `vendor/` 离线渲染库）
- `toolbar_16x16.bmp`、`toolbar_light.ico`、`toolbar_dark.ico`、`icon.svg`

## 自动化测试

```powershell
powershell -ExecutionPolicy Bypass -File .\tests\run_tests.ps1
```

当前套件覆盖格式探测、转换幂等性、安全转义、KaTeX 公式保护、同步滚动、XML 三视图、全格式就地编辑、启动菜单项常量 `NPPM_SETMENUITEMCHECK == 2064`、大文件虚拟主机导航以及离线资源完整性等 **249 项断言**。详情参见 [`tests/TEST_SPEC.md`](tests/TEST_SPEC.md)。

---

## 🌐 官方插件生态兼容性 (nppPluginList Compatibility)

本项目完全遵循 Notepad++ 官方插件清单 ([`nppPluginList`](https://github.com/notepad-plus-plus/nppPluginList)) 开源规约：
- **插件标识**：文件夹目录 `NppOmniView` 与主程序集 `NppOmniView.dll` 严格一致。
- **目标架构**：x64 原生 PE 导出表注入，兼容 Notepad++ 8.0 及以上所有 x64 版本。
- **清单模板**：已在项目根目录下提供预置的标准元数据文件 [`nppPluginList.json`](nppPluginList.json)，便于向官方插件仓库发起自动化入驻请求。

---

## 📄 开源许可证

本项目基于 [Apache License 2.0](LICENSE) 协议分发。欢迎查阅与参与贡献。
