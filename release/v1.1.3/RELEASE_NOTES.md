# NppOmniView v1.1.3 正式版发布说明

**NppOmniView (全能视图) v1.1.3** 正式发布！本次小版本聚焦于**前端资源彻底解耦与完全离线化**、**Mermaid 全 7 种图表与 SVG 双击编辑体验重构**、**CSV 编辑交互细节打磨**、**切换预览防闪现过渡**以及**全项目安全/性能清理与 249 项测试全覆盖**。

## ✨ 核心更新亮点

### 1. 前端资源拆分与第三方库全量离线化
- 将 `HtmlTemplateBuilder.cs` 中的 CSS（3,545 行）与 JS（5,781 行）拆分为独立文件 `src/NppOmniView/Assets/omniview.css` 与 `omniview.js`，C# 主模板缩减至约 1,200 行。
- 本地离线内置全部渲染依赖（`highlight.js@11.9.0` 亮/暗主题、`js-yaml@4.1.0`、`mermaid@10.9.1`、`katex@0.16.11` 及全部 20 个 `.woff2` 字体），内网/断网环境零 CDN 依赖开箱即用。
- 运行时通过 `https://omni.assets/` 虚拟主机映射启用 WebView2 缓存，大幅提升切页与大文档渲染流畅度。

### 2. 编辑体验全面升级
- **Mermaid 全图表双击编辑**：完整覆盖 `flowchart`、`sequenceDiagram`、`classDiagram`、`erDiagram`、`stateDiagram-v2`、`pie`、`gitGraph` 与 `.edgeLabel`，统一使用视口钳制编辑卡片，改为单处精准替换，不再误伤同名节点 ID。
- **SVG 双击编辑浮层**：升级为自适应浮点编辑卡片，长文本/换行自动切换 `<textarea>`，边界自动钳制防裁切，内置 `保存`/`取消` 按钮及 XML 实体转义安全写回。
- **CSV 编辑模式优化**：行号与垃圾桶删除按钮左右并排无遮挡，表格底部新增全宽虚线「在末尾添加新行」按钮并自动滚动聚焦。
- **数据类型徽章动态状态**：JSON / YAML 菜单中「切换数据类型徽章」右侧动态显示 `已显示` / `已隐藏`。

### 3. 流畅度、安全与性能
- **消除切换旧画面闪现**：在跨文档/格式切换前 0 延迟覆盖与深浅主题一致的过渡遮罩，避免旧预览突然跳变。
- **清理 1,876 行冗余死代码**（移除 6 个已弃用的 `*ScriptAnalyzer` / `*ConfigAnalyzer` 及相关死样式/脚本）。
- **路径穿越防护与内存收口**：补充 `IsPathWithinDirectory` 校验、安全释放 `FileStream` 与 5 处 `Marshal.AllocHGlobal` 非托管内存。
- **热路径优化**：预编译正则、复用 `[ThreadStatic] StringBuilder`、按 `fmt-*` 按需初始化前端控制器、防抖 HTML `resize` 监听。

### 4. 文档与测试矩阵升级
- 更新 `README.md`、`AI_AGENT_SPEC.md`、`CONTRIBUTING.md` 与 `tests/TEST_SPEC.md` 对齐最新架构。
- `tests/samples/` 扩充至 **25 个** 样本文件，覆盖全部支持格式、Mermaid 7 种图表类型与多种 CSV 分隔符。
- 自动化测试通过 **249 项** 断言（含 10 项新增离线资源与 `useExternalAssets=true` 回归测试）。

## 📦 安装与升级
1. 关闭 Notepad++。
2. 下载 `NppOmniView-v1.1.3-x64.zip`，解压后将 `NppOmniView` 目录覆盖到 `<Notepad++>\plugins\NppOmniView\`（确保包含 `Assets\` 目录）。
3. 重启 Notepad++ 即可使用。
