# AI AGENT IMPLEMENTATION & MAINTENANCE SPEC: NppOmniView (Notepad++ Plugin)

## 1. Project Identity
- **Plugin Name (Menu & DLL)**: `NppOmniView` (`NppOmniView.dll`)
- **Chinese Display Name**: `NppOmniView 全能视图`
- **Root Namespace**: `NppPlugin.OmniView`
- **Target Architecture**: `x64` (.NET Framework 4.8)
- **Target Notepad++ Plugin Directory**: `D:\Software\Notepad++\plugins\NppOmniView\`

## 2. Core Architecture & Capabilities
1. **Multi-Format Real-Time Preview**:
   - **Rich Views (8)**: **Markdown** (GFM, GitHub 5-color alerts, KaTeX, Mermaid, task lists, TOC anchor navigation, sync scroll), **JSON** (collapsible tree, dynamic type badge toggle, inline editing), **CSV/TSV/DSV** (sticky headers/row numbers, custom delimiter modal, inline cell editing, bottom add-row footer, non-overlapping delete buttons), **SVG** (pan/zoom, unified color palette, viewport-clamped inline text editor card, shape inspector, 2x PNG export), **YAML** (hierarchical tree, dynamic type badge toggle, `js-yaml` validation, 2-space beautify), **Mermaid** (`flowchart`, `sequenceDiagram`, `classDiagram`, `erDiagram`, `stateDiagram-v2`, `pie`, `gitGraph`; auto-fit viewport, zoom badge, unified palette, 2x PNG export), **HTML** (1080p default, 720p/2K/4K/custom resolutions, mobile bezel, orientation toggle, `designMode` WYSIWYG), **XML** (Tree / Grid / JSON 3-mode viewer, XPath breadcrumb, inline editing, Pretty-Print).
   - **Zero-Overhead Silent Mode**: Code files (`.ps1`, `.py`, `.cs`, `.sql`, `.sh`, `.bat`, `.ini`) and plain text (`.txt` / unknown) render lightweight metadata headers without spawning heavy DOM mirrors; supports topbar **自动收折** (`TOGGLE_AUTO_COLLAPSE`) and manual **指定预览** switching. Legacy `*ScriptAnalyzer` / `*ConfigAnalyzer` classes were removed.
2. **Decoupled Frontend & Offline Vendor Assets**:
   - Single source of truth: `src/NppOmniView/Assets/omniview.css` and `src/NppOmniView/Assets/omniview.js`.
   - Offline libraries under `src/NppOmniView/Assets/vendor/`: `highlight.js@11.9.0` (light/dark CSS), `js-yaml@4.1.0`, `mermaid@10.9.1`, `katex@0.16.11` (woff2-only fonts).
   - Runtime (`PreviewDockForm.cs`) maps `https://omni.assets/` -> `<pluginDir>\Assets` and passes `useExternalAssets: true` to `BuildOmniViewHtml(...)`.
   - Unit tests call `BuildOmniViewHtml(...)` with default `useExternalAssets: false`, which caches and inlines `omniview.css`/`omniview.js` from disk so HTML string assertions stay valid without duplicating code in C#.
   - `DOMContentLoaded` dispatches initialization strictly by `document.body.classList` (`fmt-*`).
3. **Unsaved Buffer & Large File Support**:
   - Reads directly from Scintilla memory via `SCI_GETTEXT` (`BufferReader.GetCurrentDocument()`). Unsaved tabs skip `File.Exists` disk stats.
   - Documents >= 1.5 MB are written to double-buffered files under `%LOCALAPPDATA%\NppOmniView\preview_cache` and served via `https://omni.preview/`.
   - **Critical regression guard**: `NppMsg.NPPM_SETMENUITEMCHECK` MUST remain `NPPMSG + 40` (`2064`), never `NPPMSG + 38` (`NPPM_SAVECURRENTFILE = 2062`).
4. **In-Place Formatting & Conversion**:
   - All editor mutations are wrapped in `SCI_BEGINUNDOACTION` (2078) / `SCI_ENDUNDOACTION` (2079).
   - `WebResourceRequested` validates local paths via `IsPathWithinDirectory` to block `../` traversal and safely disposes `FileStream` on errors.
   - `Main.cs` releases all 5 `Marshal.AllocHGlobal` unmanaged allocations on `NPPN_SHUTDOWN`.
5. **Shortcuts & Visual Feedback**:
   - `Ctrl+Alt+P`: Toggle dock panel.
   - `Ctrl+Alt+F`: Smart format/beautify.
   - `F11` / `Alt+Enter`: Zen fullscreen mode.
   - `F2`: Toggle viewport edit mode.
   - `SCN_MODIFIED` triggers immediate `NotifyTypingPending` before the 280ms debounce timer; `WebView2.DefaultBackgroundColor` tracks Notepad++ dark mode (`#1e1e1e` vs `#ffffff`).

## 3. Directory Structure
- `assets/`: `icon.svg`, `toolbar_16x16.bmp`, `toolbar_light.ico`, `toolbar_dark.ico`
- `src/ExportPatcher/`: `dnlib`-based PE export table injector (`ExportPatcher.csproj`)
- `src/NppOmniView/`: Main plugin (`NppOmniView.csproj`), copying `Assets/**/*` to output
  - `Assets/`: `omniview.css`, `omniview.js`, `vendor/`
  - `Core/`: `BufferReader.cs`, `FormatProcessor.cs`, `HtmlTemplateBuilder.cs`, `MarkdownMathProcessor.cs`, `MultiFormatDetector.cs`, `NppInterop.cs`
  - `Forms/`: `PreviewDockForm.cs`
  - `Main.cs`
- `tests/`: `run_tests.ps1` (249 assertions), `TEST_SPEC.md`, `samples/` (25 files covering all rich formats, Mermaid diagram types, CSV delimiters, code/config/plain text, and `assets/`)
- `dist/NppOmniView/`: Ready-to-deploy compiled plugin folder

## 4. Build, Test & Deploy
Run from repository root:
```powershell
powershell -ExecutionPolicy Bypass -File .\pack_for_agent.ps1 -DeployToNpp
```
When updating frontend code, run `node --check src/NppOmniView/Assets/omniview.js` before deploying.
