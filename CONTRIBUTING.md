# 贡献指南 (Contributing Guide)

感谢您对 **NppOmniView (全能视图)** 项目的关注与支持！欢迎提交 Issue、功能建议或 Pull Request。为保持插件在 Notepad++ 宿主环境下的稳定性与性能，请遵循以下规约。

## 开发环境要求
1. **操作系统**：Windows 10 / Windows 11 (x64)
2. **工具链**：Visual Studio 2022（或 VS Code + C# Dev Kit）、.NET Framework 4.8 Developer Pack、.NET SDK (`dotnet` CLI v6.0+)
3. **宿主与运行时**：Notepad++ x64 (推荐 v8.5+)、Microsoft Edge WebView2 Runtime

## 架构与构建流程
NppOmniView 使用 C# 编写，并通过 `ExportPatcher` 向托管 DLL 注入 Win32 C 导出函数；前端样式、交互脚本与第三方渲染库已独立维护在 `src/NppOmniView/Assets/` 下，通过 `https://omni.assets/` 虚拟主机离线加载。

```text
[C# 源码 (net48)] ──> dotnet build ──> [NppOmniView.dll]
                                              │
[ExportPatcher.exe (dnlib)] ──注入 PE 导出表──┘
                                              │
[Assets/ (CSS, JS, vendor)] ──随包拷贝───────┴──> dist/NppOmniView/
```

### 一键构建与测试

```powershell
powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1
```

该脚本自动执行：
1. 构建 `ExportPatcher.exe`
2. 构建 `NppOmniView.csproj`（自动拷贝 `Assets/**/*`）
3. 注入原生 PE 导出表 (`isUnicode`, `setInfo`, `getName`, `getFuncsArray`, `beNotified`, `messageProc`)
4. 执行 `tests/run_tests.ps1`（全部 **249 项** 断言）
5. 输出完整分发包至 `dist/NppOmniView/`（含 `Assets/` 与 `samples/`）

## 自动化测试与前端校验
- 提交前必须确保全部回归测试 100% 通过：
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\tests\run_tests.ps1
  ```
- 修改 `src/NppOmniView/Assets/omniview.js` 后，建议先用 `node --check src/NppOmniView/Assets/omniview.js` 校验语法。
- 新增格式嗅探规则、转换器或交互功能时，需同步补充 `tests/run_tests.ps1`、`tests/samples/` 与 `tests/TEST_SPEC.md`。

## 代码与资源规范
- **前端资源**：不要再把大段 CSS/JS 写回 `HtmlTemplateBuilder.cs`，统一在 `src/NppOmniView/Assets/omniview.css` 与 `omniview.js` 中维护；离线库升级时请保持 `vendor/katex/fonts/` 仅保留 `.woff2`。
- **编码与性能**：源文件使用 UTF-8，核心公共类与复杂逻辑附带清晰中文注释；避免在 Scintilla 热路径和循环中分配大对象或重复 `new Regex(...)`。
- **安全规范**：本地资源映射必须经过 `IsPathWithinDirectory` 路径边界校验，避免 `../` 穿越。

## 分支与提交规范
- 分支命名：`feat/<name>`、`fix/<name>`、`docs/<name>`
- 提交信息推荐遵循 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)（例如 `feat:`、`fix:`、`docs:`、`refactor:`）。
