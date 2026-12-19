using System;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;

using System.Text.RegularExpressions;

using Markdig;
using Markdig.Extensions.AutoIdentifiers;

namespace NppPlugin.OmniView.Core
{
    public static class HtmlTemplateBuilder
    {

        // ==================== 静态前端资源加载与缓存 (Single Source of Truth: Assets/) ====================
        private static string _cachedCss;
        private static string _cachedJs;
        private static string _cachedAssetsRoot;
        private static readonly object _assetLock = new object();

        public static string ResolveAssetsDirectory()
        {
            if (_cachedAssetsRoot != null && Directory.Exists(_cachedAssetsRoot))
                return _cachedAssetsRoot;

            try
            {
                string asmDir = Path.GetDirectoryName(typeof(HtmlTemplateBuilder).Assembly.Location) ?? "";
                string[] candidates = new[]
                {
                    Path.Combine(asmDir, "Assets"),
                    Path.Combine(asmDir, "..", "..", "..", "Assets"),
                    Path.Combine(AppDomain.CurrentDomain.BaseDirectory ?? "", "Assets")
                };
                foreach (var c in candidates)
                {
                    string full = Path.GetFullPath(c);
                    if (Directory.Exists(full) && File.Exists(Path.Combine(full, "omniview.css")))
                    {
                        _cachedAssetsRoot = full;
                        return full;
                    }
                }
            }
            catch { }
            return null;
        }

        private static void EnsureInlineAssetsLoaded()
        {
            if (_cachedCss != null && _cachedJs != null) return;
            lock (_assetLock)
            {
                if (_cachedCss != null && _cachedJs != null) return;
                string root = ResolveAssetsDirectory();
                if (!string.IsNullOrEmpty(root))
                {
                    string cssFile = Path.Combine(root, "omniview.css");
                    string jsFile = Path.Combine(root, "omniview.js");
                    if (File.Exists(cssFile)) _cachedCss = File.ReadAllText(cssFile, Encoding.UTF8);
                    if (File.Exists(jsFile)) _cachedJs = File.ReadAllText(jsFile, Encoding.UTF8);
                }
                if (_cachedCss == null) _cachedCss = "";
                if (_cachedJs == null) _cachedJs = "";
            }
        }
        private static readonly MarkdownPipeline MdPipeline = new MarkdownPipelineBuilder()
            .UseAutoIdentifiers(AutoIdentifierOptions.GitHub)
            .UseAdvancedExtensions()
            .UsePragmaLines()
            .Build();

        private static readonly JavaScriptSerializer JsonSerializer = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };

        private static readonly System.Text.RegularExpressions.Regex SvgDataUriRegex = new System.Text.RegularExpressions.Regex(
            @"!\[(?<alt>[^\]]*)\]\(data:image\/svg\+xml(?:;[a-zA-Z0-9_\-]+)*,\s*(?<svg><svg[\s\S]*?<\/svg>)\s*\)",
            System.Text.RegularExpressions.RegexOptions.Compiled | System.Text.RegularExpressions.RegexOptions.IgnoreCase);

        /// <summary>
        /// 自动规范化 Markdown 中通过 Data URI 直接嵌入裸露 SVG 源码的语法，将其转换为标准的 Base64 编码，防止 CommonMark 规范因空格与尖括号解析退化
        /// </summary>
        public static string NormalizeSvgDataUris(string md)
        {
            if (string.IsNullOrEmpty(md)) return string.Empty;
            return SvgDataUriRegex.Replace(md, match =>
            {
                string alt = match.Groups["alt"].Value;
                string svg = match.Groups["svg"].Value;
                try
                {
                    string b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(svg));
                    return "![" + alt + "](data:image/svg+xml;base64," + b64 + ")";
                }
                catch
                {
                    return match.Value;
                }
            });
        }

        /// <summary>
        /// 将 Markdown 文本解析转换为高质量 HTML，集成 LaTeX 数学公式智能隔离预处理与行号精准对齐
        /// </summary>
        private static readonly Regex LocalAbsImgRegex = new Regex(@"(<img\b[^>]*?\bsrc=['\""])(?:file:\/\/\/)?([a-zA-Z]):[\\/]([^'\""]*?)(['\""])", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        /// <summary>
        /// 将本地物理绝对路径（如 C:\... 或 file:///C:/...）无缝转写为沙箱可安全读取的虚拟本地请求
        /// </summary>
        public static string NormalizeLocalAbsolutePaths(string html)
        {
            if (string.IsNullOrEmpty(html)) return html;
            return LocalAbsImgRegex.Replace(html, m =>
            {
                string prefix = m.Groups[1].Value;
                string drive = m.Groups[2].Value.ToUpperInvariant();
                string rest = m.Groups[3].Value.Replace('\\', '/');
                string suffix = m.Groups[4].Value;
                return prefix + "https://local.doc/__abs__/" + drive + "/" + rest + suffix;
            });
        }

        public static string ConvertMarkdownToHtml(string md)
        {
            if (string.IsNullOrEmpty(md)) return string.Empty;
            string preprocessed = NormalizeSvgDataUris(md);
            preprocessed = MarkdownMathProcessor.Preprocess(preprocessed, out var mathItems);
            string html = Markdown.ToHtml(preprocessed, MdPipeline);
            html = NormalizeLocalAbsolutePaths(html);
            return MarkdownMathProcessor.Postprocess(html, mathItems);
        }

        private static string SafeEmbedJson(string json)
        {
            if (string.IsNullOrEmpty(json)) return "\"\"";
            return json.Replace("</", "<\\/").Replace("<!--", "<\\!--");
        }

        // ==================== VECTOR SVG ICONS (Crisp, Lucide / Feather Style) ====================
        private const string IconChevronDown = "<svg class='chevron-icon' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>";
        private const string IconJson = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1'/><path d='M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'/></svg>";
        private const string IconCsv = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='18' height='18' x='3' y='3' rx='2'/><path d='M3 9h18'/><path d='M3 15h18'/><path d='M9 3v18'/><path d='M15 3v18'/></svg>";
        private const string IconMarkdown = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'/><polyline points='14 2 14 8 20 8'/><line x1='16' y1='13' x2='8' y2='13'/><line x1='16' y1='17' x2='8' y2='17'/><polyline points='10 9 9 9 8 9'/></svg>";
        private const string IconHtml = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='10'/><line x1='2' y1='12' x2='22' y2='12'/><path d='M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'/></svg>";
        private const string IconCode = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='16 18 22 12 16 6'/><polyline points='8 6 2 12 8 18'/></svg>";
        private const string IconSparkles = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z'/></svg>";
        private const string IconCompress = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 14h6v6'/><path d='M20 10h-6V4'/><path d='m14 10 7-7'/><path d='m3 21 7-7'/></svg>";
        private const string IconAlign = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><line x1='21' x2='3' y1='6' y2='6'/><line x1='21' x2='3' y1='12' y2='12'/><line x1='21' x2='3' y1='18' y2='18'/></svg>";
        private const string IconExport = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'/><polyline points='7 10 12 15 17 10'/><line x1='12' x2='12' y1='15' y2='3'/></svg>";
        private const string IconEmptyDoc = "<svg width='48' height='48' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'><path d='M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z'/><polyline points='14 2 14 8 20 8'/><line x1='9' y1='13' x2='15' y2='13'/><line x1='9' y1='17' x2='13' y2='17'/></svg>";
        private const string IconDatabase = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><ellipse cx='12' cy='5' rx='9' ry='3'/><path d='M21 12c0 1.66-4 3-9 3s-9-1.34-9-3'/><path d='M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5'/></svg>";
        private const string IconTag = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2Z'/><path d='M7 7h.01'/></svg>";
        private const string IconExpand = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='15 3 21 3 21 9'/><polyline points='9 21 3 21 3 15'/><line x1='21' x2='14' y1='3' y2='10'/><line x1='3' x2='10' y1='21' y2='14'/></svg>";
        private const string IconCollapse = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='4 14 10 14 10 20'/><polyline points='20 10 14 10 14 4'/><line x1='14' x2='21' y1='10' y2='3'/><line x1='3' x2='10' y1='21' y2='14'/></svg>";
        private const string IconCopy = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='9' y='9' width='13' height='13' rx='2'></rect><path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'></path></svg>";
        private const string IconSave = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><path d='M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z'/><polyline points='17 21 17 13 7 13 7 21'/><polyline points='7 3 7 8 15 8'/></svg>";
        private const string IconSvg = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 19l7-7 3 3-7 7-3-3z'/><path d='M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z'/><path d='M2 2l7.586 7.586'/><circle cx='11' cy='11' r='2'/></svg>";
        private const string IconYaml = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><line x1='4' x2='20' y1='21' y2='21'/><line x1='4' x2='20' y1='3' y2='3'/><line x1='4' x2='20' y1='12' y2='12'/><line x1='12' x2='12' y1='3' y2='21'/></svg>";
        private const string IconMermaid = "<svg width='15' height='15' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='18' cy='5' r='3'/><circle cx='6' cy='12' r='3'/><circle cx='18' cy='19' r='3'/><line x1='8.59' x2='15.42' y1='13.51' y2='17.49'/><line x1='15.41' x2='8.59' y1='6.51' y2='10.49'/></svg>";
        private const string IconZoomIn = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='11' cy='11' r='8'/><line x1='21' x2='16.65' y1='21' y2='16.65'/><line x1='11' x2='11' y1='8' y2='14'/><line x1='8' x2='14' y1='11' y2='11'/></svg>";
        private const string IconZoomOut = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='11' cy='11' r='8'/><line x1='21' x2='16.65' y1='21' y2='16.65'/><line x1='8' x2='14' y1='11' y2='11'/></svg>";
        private const string IconReset = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'/><path d='M3 3v5h5'/></svg>";
        private const string IconGrid = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='7' height='7' x='3' y='3' rx='1'/><rect width='7' height='7' x='14' y='3' rx='1'/><rect width='7' height='7' x='14' y='14' rx='1'/><rect width='7' height='7' x='3' y='14' rx='1'/></svg>";
        private const string IconDeviceDesktop = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='20' height='14' x='2' y='3' rx='2'/><line x1='8' x2='16' y1='21' y2='21'/><line x1='12' x2='12' y1='17' y2='21'/></svg>";
        private const string IconDeviceTablet = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='16' height='20' x='4' y='2' rx='2'/><line x1='12' x2='12.01' y1='18' y2='18'/></svg>";
        private const string IconDeviceMobile = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='14' height='20' x='5' y='2' rx='2'/><line x1='12' x2='12.01' y1='18' y2='18'/></svg>";
        private const string IconEdit = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z'/><path d='m15 5 4 4'/></svg>";
        private const string IconPlus = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/></svg>";
        private const string IconTrash = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='3 6 5 6 21 6'/><path d='M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'/></svg>";
        private const string IconCheck = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='20 6 9 17 4 12'/></svg>";
        private const string IconClose = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><line x1='18' y1='6' x2='6' y2='18'/><line x1='6' y1='6' x2='18' y2='18'/></svg>";
        private const string IconReplace = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m17 2 4 4-4 4'/><path d='M3 11v-1a4 4 0 0 1 4-4h14'/><path d='m7 22-4-4 4-4'/><path d='M21 13v1a4 4 0 0 1-4 4H3'/></svg>";
        private const string IconRotate = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'/><path d='M3 3v5h5'/><path d='M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16'/><path d='M16 16h5v5'/></svg>";
        private const string IconMaximize = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'/></svg>";
        private const string IconMinimize = "<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3'/></svg>";
        private const string IconSearch = "<svg class='search-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='11' cy='11' r='8'/><path d='m21 21-4.35-4.35'/></svg>";
        private const string IconBook = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 19.5A2.5 2.5 0 0 1 6.5 17H20'/><path d='M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z'/></svg>";
        private const string IconList = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><line x1='8' y1='6' x2='21' y2='6'/><line x1='8' y1='12' x2='21' y2='12'/><line x1='8' y1='18' x2='21' y2='18'/><line x1='3' y1='6' x2='3.01' y2='6'/><line x1='3' y1='12' x2='3.01' y2='12'/><line x1='3' y1='18' x2='3.01' y2='18'/></svg>";
        private const string IconSync = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m3 12 4-4 4 4'/><path d='M7 8v10a2 2 0 0 0 2 2h10'/><path d='m21 12-4 4-4-4'/><path d='M17 16V6a2 2 0 0 0-2-2H5'/></svg>";
        private const string IconShield = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'/></svg>";
        private const string IconTerminal = "<svg class='btn-icon' width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='4 17 10 11 4 5'/><line x1='12' y1='19' x2='20' y2='19'/></svg>";
        private const string IconLightbulb = "<svg class='tip-svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5'/><path d='M9 18h6'/><path d='M10 22h4'/></svg>";

        private static string BuildAutoCollapseButton(bool isEnabled)
        {
            string activeCls = isEnabled ? " active" : "";
            string title = isEnabled
                ? "自动收折：已开启（切换至纯文本/源码等无富预览文档时自动收起侧边栏，点击关闭）"
                : "自动收折：已关闭（切换至任意文档时保持侧边栏展开，点击开启）";
            return @"<button class='btn btn-auto-collapse" + activeCls + @"' id='btn-auto-collapse' onclick=""postAct('TOGGLE_AUTO_COLLAPSE')"" title='" + title + @"'>" + IconCollapse + @"<span>自动收折</span></button>";
        }

        private static string BuildFullscreenButton()
        {
            return @"<button class='btn btn-zen-fullscreen' id='btn-zen-fullscreen' onclick='toggleZenFullscreen()' title='全屏沉浸展示 (快捷键 F11 / Alt+Enter)'>" + IconMaximize + @"<span>全屏</span></button>";
        }

        private static string BuildEditButton(DocFormat fmt)
        {
            string label = "编辑源码";
            if (fmt == DocFormat.Markdown) label = "编辑文档";
            else if (fmt == DocFormat.Csv) label = "编辑表格";
            else if (fmt == DocFormat.Code) label = "编辑代码";
            return @"<button class='btn btn-edit-toggle primary' id='btn-enter-edit' onclick='enterEditMode()' title='在当前视口直接编辑 (快捷键 F2)'>" + IconEdit + @"<span>" + label + @"</span></button>";
        }


        private static string BuildDropdownItem(string act, string iconCls, string iconSvg, string title, string subtitle, string badgeText)
        {
            return @"
                <button class='dropdown-item' onclick=""postAct('" + act + @"')"">
                    <span class='item-icon " + iconCls + @"'>" + iconSvg + @"</span>
                    <div class='item-content'>
                        <span class='item-title'>" + title + @"</span>
                        <span class='item-subtitle'>" + subtitle + @"</span>
                    </div>
                    <span class='item-action-tag'>" + badgeText + @"</span>
                </button>";
        }

        private static string BuildDropdownHeader(string title) => "<div class='dropdown-header'>" + title + "</div>";
        private const string DropdownDivider = "<div class='dropdown-divider'></div>";

        private static string BuildPalettePopoverHtml(string prefix)
        {
            string defaultColor = prefix == "svg" ? "none" : "#ffffff";
            string defaultName = prefix == "svg" ? "不显示" : "白色";
            string initialSwatchCls = prefix == "svg" ? "color-swatch-badge swatch-none" : "color-swatch-badge";
            string initialSwatchStyle = prefix == "svg" ? "" : "style='background:#ffffff;'";

            return @"
                <div class='palette-dropdown-wrap' id='" + prefix + @"-palette-wrap'>
                    <button class='btn-pill' id='btn-" + prefix + @"-bg' onclick='togglePalettePopover(""" + prefix + @""", event)' title='打开调色盘选择画布背景'>
                        <span class='" + initialSwatchCls + @"' id='" + prefix + @"-bg-indicator' " + initialSwatchStyle + @"></span>
                        <span id='" + prefix + @"-bg-text'>背景: " + defaultName + @"</span>
                        " + IconChevronDown + @"
                    </button>
                    <div class='palette-popover' id='" + prefix + @"-palette-popover' onclick='event.stopPropagation()'>
                        <div class='palette-header-row'>
                            <span class='palette-header'>预设背景颜色</span>
                            <button class='btn-palette-close' onclick='closeAllPalettePopovers()' title='关闭调色盘 (Esc)'>" + IconClose + @"</button>
                        </div>
                        <div class='palette-grid'>
                            <button class='palette-chip' data-color='none' onclick='setCanvasBg(""" + prefix + @""", ""none"", ""不显示"", true)' title='透明无底色 (棋盘格)'>
                                <span class='color-swatch-badge swatch-none'></span>
                                <span>不显示</span>
                            </button>
                            <button class='palette-chip' data-color='#ffffff' onclick='setCanvasBg(""" + prefix + @""", ""#ffffff"", ""白色"", true)' title='纯白 (#ffffff)'>
                                <span class='color-swatch-badge' style='background:#ffffff;'></span>
                                <span>白色</span>
                            </button>
                            <button class='palette-chip' data-color='#f8fafc' onclick='setCanvasBg(""" + prefix + @""", ""#f8fafc"", ""浅灰"", true)' title='柔和浅灰 (#f8fafc)'>
                                <span class='color-swatch-badge' style='background:#f8fafc;'></span>
                                <span>浅灰</span>
                            </button>
                            <button class='palette-chip' data-color='#faf8f5' onclick='setCanvasBg(""" + prefix + @""", ""#faf8f5"", ""暖米"", true)' title='温润纸张 (#faf8f5)'>
                                <span class='color-swatch-badge' style='background:#faf8f5;'></span>
                                <span>暖米</span>
                            </button>
                            <button class='palette-chip' data-color='#1e293b' onclick='setCanvasBg(""" + prefix + @""", ""#1e293b"", ""蓝灰"", true)' title='深蓝灰 (#1e293b)'>
                                <span class='color-swatch-badge' style='background:#1e293b;'></span>
                                <span>蓝灰</span>
                            </button>
                            <button class='palette-chip' data-color='#121214' onclick='setCanvasBg(""" + prefix + @""", ""#121214"", ""暗黑"", true)' title='暗夜黑 (#121214)'>
                                <span class='color-swatch-badge' style='background:#121214;'></span>
                                <span>暗黑</span>
                            </button>
                        </div>
                        <div class='palette-divider'></div>
                        <div class='palette-custom-row'>
                            <span class='palette-custom-label'>自定义调色盘:</span>
                            <div class='palette-custom-pickers'>
                                <div class='native-color-wrap' title='点击打开系统调色盘'>
                                    <input type='color' id='" + prefix + @"-custom-color' value='#ffffff' oninput='onCanvasCustomColorInput(""" + prefix + @""", this.value)' onchange='onCanvasCustomColorChange(""" + prefix + @""", this.value)' />
                                </div>
                                <input type='text' id='" + prefix + @"-custom-hex' class='hex-input' value='#FFFFFF' maxlength='7' onchange='onCanvasHexChange(""" + prefix + @""", this.value)' placeholder='#HEX' title='输入 HEX 颜色代码' />
                            </div>
                        </div>
                    </div>
                </div>";
        }

        private static string BuildUnifiedViewSwitchGroup(DocFormat currentFmt)
        {
            var sb = new StringBuilder();
            sb.Append(BuildDropdownHeader("视图模式切换"));
            if (currentFmt != DocFormat.Markdown)
                sb.Append(BuildDropdownItem("FORCE_MD", "icon-md", IconMarkdown, "切换为 Markdown 预览", "解析富文本排版与嵌入图表", "视图"));
            if (currentFmt != DocFormat.Json)
                sb.Append(BuildDropdownItem("FORCE_JSON", "icon-json", IconJson, "切换为 JSON 预览", "交互式折叠语法树与类型标记", "视图"));
            if (currentFmt != DocFormat.Csv)
                sb.Append(BuildDropdownItem("FORCE_CSV", "icon-csv", IconCsv, "切换为 CSV 预览", "二维数据网格与单元格编辑", "视图"));
            if (currentFmt != DocFormat.Svg)
                sb.Append(BuildDropdownItem("FORCE_SVG", "icon-svg", IconSvg, "切换为 SVG 预览", "矢量图形渲染、缩放与转图", "视图"));
            if (currentFmt != DocFormat.Yaml)
                sb.Append(BuildDropdownItem("FORCE_YAML", "icon-yaml", IconYaml, "切换为 YAML 预览", "结构化配置大纲树与语法校验", "视图"));
            if (currentFmt != DocFormat.Mermaid)
                sb.Append(BuildDropdownItem("FORCE_MERMAID", "icon-mermaid", IconMermaid, "切换为 Mermaid 预览", "架构图、流程图与时序图渲染", "视图"));
            if (currentFmt != DocFormat.Html)
                sb.Append(BuildDropdownItem("FORCE_HTML", "icon-html", IconHtml, "切换为 HTML 预览", "网页与响应式视口沙箱预览", "视图"));
            if (currentFmt != DocFormat.Xml)
                sb.Append(BuildDropdownItem("FORCE_XML", "icon-xml", IconCode, "切换为 XML 树状预览", "交互式 XML DOM 节点树与属性大纲", "视图"));
            return sb.ToString();
        }

        private static string BuildDropdownAction(string onclickJs, string iconCls, string iconSvg, string title, string subtitle, string badgeText, string idAttr = "", string titleIdAttr = "")
        {
            string idPart = string.IsNullOrEmpty(idAttr) ? "" : " id='" + idAttr + "'";
            string titleIdPart = string.IsNullOrEmpty(titleIdAttr) ? "" : " id='" + titleIdAttr + "'";
            return "<button class='dropdown-item'" + idPart + " onclick=\"" + onclickJs + "\">" +
                   "<span class='item-icon " + iconCls + "'>" + iconSvg + "</span>" +
                   "<div class='item-content'><span class='item-title'" + titleIdPart + ">" + title + "</span>" +
                   "<span class='item-subtitle'>" + subtitle + "</span></div>" +
                   "<span class='item-action-tag'>" + badgeText + "</span></button>";
        }

        private static string BuildCompactZoomControls(string zoomFn, string fitFn, string zoomTagId)
        {
            return "<div class='zoom-compact-group'>" +
                   "<button class='btn-pill btn-icon-pill' onclick='" + zoomFn + "(0.8)' title='缩小'>" + IconZoomOut + "</button>" +
                   "<span id='" + zoomTagId + "' class='zoom-badge' onclick='" + fitFn + "()' style='cursor:pointer;' title='点击适应窗口'>100%</span>" +
                   "<button class='btn-pill btn-icon-pill' onclick='" + zoomFn + "(1.2)' title='放大'>" + IconZoomIn + "</button>" +
                   "</div>";
        }

        private static string BuildSilentModeView(string iconSvg, string title, string desc, int lineCount, int charCount, DocFormat fmt, out string topbarLeftExtras, out string toolbarButtons)
        {
            double sizeKb = Math.Round((double)charCount / 1024.0, 1);
            topbarLeftExtras = "<span class='stats-tag'>" + lineCount + " 行 · " + (sizeKb > 0 ? sizeKb + " KB" : charCount + " B") + "</span>";
            toolbarButtons = @"
                    <div class='dropdown'>
                        <button class='btn primary btn-dropdown'><span>指定预览</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            " + BuildUnifiedViewSwitchGroup(fmt) + @"
                        </div>
                    </div>";
            return @"
                    <div class='simple-code-container'>
                        <div class='simple-empty-state'>
                            <div class='simple-empty-icon'>" + iconSvg + @"</div>
                            <div class='simple-empty-title'>" + title + @"</div>
                            <div class='simple-empty-desc'>" + desc + @"</div>
                        </div>
                    </div>";
        }

        public static string BuildOmniViewHtml(DocumentContext doc, DetectionResult det, string baseHref = "", bool isDarkMode = false, bool autoCollapseEnabled = true, bool useExternalAssets = false)
        {
            doc = doc ?? new DocumentContext { Content = string.Empty, FullPath = string.Empty, Extension = string.Empty };
            det = det ?? new DetectionResult { Format = DocFormat.Unknown, Reason = "未知格式" };
            string baseTag = string.IsNullOrEmpty(baseHref) ? "" : "<base href=\"" + baseHref + "\" />";
            string statusTag = doc.IsSavedOnDisk ? "已保存" : "未保存缓冲区";
            string safeReason = WebUtility.HtmlEncode(det.Reason ?? "");
            string darkModeClass = isDarkMode ? "dark-mode" : "";
            string formatClass = "fmt-" + det.Format.ToString().ToLowerInvariant();

            string bodyContent = "";
            string toolbarButtons = "";
            string topbarLeftExtras = "";
            string fmtBadge = det.Format.ToString().ToUpperInvariant();
            string badgeClass = "badge-" + det.Format.ToString().ToLowerInvariant();
            if (det.Format == DocFormat.Unknown)
            {
                fmtBadge = "纯文本 (未识别)";
                badgeClass = "badge-unknown";
            }
            else if (det.Format == DocFormat.Code)
            {
                string lang = !string.IsNullOrEmpty(det.DetectedLanguage) ? det.DetectedLanguage : MultiFormatDetector.GetLanguageForExtension(doc.Extension);
                fmtBadge = "CODE: " + lang.ToUpperInvariant();
                if (lang.Equals("powershell", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-powershell";
                }
                else if (lang.Equals("batch", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-batch";
                }
                else if (lang.Equals("sql", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-sql";
                }
                else if (lang.Equals("bash", StringComparison.OrdinalIgnoreCase) || lang.Equals("shell", StringComparison.OrdinalIgnoreCase) || lang.Equals("sh", StringComparison.OrdinalIgnoreCase) || lang.Equals("zsh", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-shell";
                }
                else if (lang.Equals("python", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-python";
                }
                else if (lang.Equals("ini", StringComparison.OrdinalIgnoreCase) || lang.Equals("toml", StringComparison.OrdinalIgnoreCase) || lang.Equals("cfg", StringComparison.OrdinalIgnoreCase) || lang.Equals("conf", StringComparison.OrdinalIgnoreCase))
                {
                    formatClass = "fmt-code fmt-ini";
                }
            }

            string loadingTitle = "正在智能解析与渲染文档视图...";
            string loadingSub = "全能视图 · 0ms 内存桥接 · 毫秒级流体渲染";
            switch (det.Format)
            {
                case DocFormat.Json:
                    loadingTitle = "正在解析并构建 JSON 交互树...";
                    loadingSub = "交互折叠大纲 · 键值就地编辑 · 智能类型徽章";
                    break;
                case DocFormat.Csv:
                    loadingTitle = "正在解析并排版电子表格网格...";
                    loadingSub = "多分隔符自适应 · 单元格双向编辑 · 列宽对齐";
                    break;
                case DocFormat.Markdown:
                    loadingTitle = "正在排版 Markdown 富文本与公式...";
                    loadingSub = "GFM 规范 · GitHub 警告块 · KaTeX 引擎 · TOC 平滑导航";
                    break;
                case DocFormat.Svg:
                    loadingTitle = "正在初始化 SVG 矢量画布与图形...";
                    loadingSub = "无损平移缩放 · 矢量形状检视 · 统一调色盘";
                    break;
                case DocFormat.Yaml:
                    loadingTitle = "正在解析并构建 YAML 配置树...";
                    loadingSub = "js-yaml 结构解析 · 规范美化 · 树状行内编辑";
                    break;
                case DocFormat.Mermaid:
                    loadingTitle = "正在计算并排版矢量架构图...";
                    loadingSub = "1:1 矢量抗锯齿 · 自适应视口等比缩放 · 节点编辑";
                    break;
                case DocFormat.Html:
                    loadingTitle = "正在准备超清视口沙箱环境...";
                    loadingSub = "多分辨率预设 · 原生所见即所得 · 移动端外框";
                    break;
                case DocFormat.Xml:
                    loadingTitle = "正在解析并构建 XML 交互树...";
                    loadingSub = "DOM 节点折叠 · 属性胶囊检视 · 规范美化";
                    break;
                case DocFormat.Code:
                    loadingTitle = "正在读取源码元数据与环境...";
                    loadingSub = "轻量代码概览 · 统计分析 · 按需全屏展演";
                    break;
            }

            if (det.Format == DocFormat.Markdown)
            {
                topbarLeftExtras = @"
                    <button class='btn-pill active' id='btn-sync-scroll' onclick='toggleSyncScroll()' title='双向同步滚动：编辑区与预览窗口锁定同步 (点击切换)'>" + IconSync + @"<span>同步滚动</span></button>";
                toolbarButtons = BuildEditButton(DocFormat.Markdown) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='更多操作与视图切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("文档数据转换") + @"
                                " + BuildDropdownItem("MD_TO_HTML", "icon-html", IconHtml, "导出为 HTML 源码", "解析为 HTML 标记并写入文档", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Markdown) + @"
                        </div>
                    </div>";
                bodyContent = @"
                    <div id='md-container' class='md-body'>" + ConvertMarkdownToHtml(doc.Content) + @"</div>";
            }
            else if (det.Format == DocFormat.Json)
            {
                topbarLeftExtras = @"
                    <div class='topbar-search-wrap'>
                        <input id='json-filter' type='text' placeholder='搜索键或值...' oninput='filterJsonTree(this.value)' />
                        <span id='json-stats' class='stats-tag'></span>
                    </div>";
                toolbarButtons = @"
                    <button class='btn btn-icon-only' onclick='expandAllJson()' title='全部展开'>" + IconExpand + @"</button>
                    <button class='btn btn-icon-only' onclick='collapseAllJson()' title='全部折叠'>" + IconCollapse + @"</button>
                    <button class='btn' onclick=""postAct('JSON_BEAUTIFY')"" title=""按 2 空格美化缩进 (Ctrl+Alt+F)"">" + IconSparkles + @"<span>美化</span></button>
                    " + BuildEditButton(DocFormat.Json) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='更多操作、转换与视图切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("JSON 工具") + @"
                                <button class='dropdown-item active' id='btn-toggle-types' onclick='toggleJsonTypes()'><span class='item-icon icon-json'>" + IconTag + @"</span><div class='item-content'><span class='item-title'>切换数据类型徽章</span><span class='item-subtitle'>显示或隐藏 str / num / bool 类型标签</span></div><span class='item-action-tag' id='types-action-tag'>已显示</span></button>
                                <button class='dropdown-item' onclick='copyFormattedJson()'><span class='item-icon icon-json'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制格式化 JSON</span><span class='item-subtitle'>复制 2 空格缩进结果到剪贴板</span></div><span class='item-action-tag'>复制</span></button>
                                " + BuildDropdownItem("JSON_MINIFY", "icon-json", IconCompress, "压缩为单行 JSON", "移除冗余空白与换行并写回文档", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("文档数据转换") + @"
                                " + BuildDropdownItem("JSON_TO_CSV", "icon-csv", IconCsv, "转换 JSON &rarr; CSV 表格", "将扁平对象数组转为标准逗号表格", "写入") + @"
                                " + BuildDropdownItem("JSON_TO_MD", "icon-md", IconMarkdown, "转换 JSON &rarr; Markdown 表格", "将数组数据转为 MD 管道语法表格", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Json) + @"
                        </div>
                    </div>";
                string rawJsonLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <div id='json-root' class='json-container'></div>
                    <script>window.__RAW_JSON__ = " + rawJsonLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Csv)
            {
                var rows = FormatProcessor.ParseCsv(doc.Content);
                char delim = FormatProcessor.DetectCsvDelimiter(doc.Content);
                string delimName;
                switch (delim)
                {
                    case '\t': delimName = "TSV"; break;
                    case ';': delimName = "分号"; break;
                    case '|': delimName = "竖线"; break;
                    case ',': delimName = "逗号"; break;
                    default: delimName = "'" + delim + "'"; break;
                }
                topbarLeftExtras = @"
                    <button id='csv-delim-pill' class='btn-pill delim-pill-btn' onclick='openCsvDelimModal()' title='点击更换表格分隔符 (逗号/Tab/分号/竖线/自定义)'>
                        " + IconReplace + @"<span class='pill-val'>" + delimName + @"</span>
                    </button>
                    <div class='topbar-search-wrap'>
                        <div class='search-input-inner'>
                            " + IconSearch + @"
                            <input id='csv-filter' type='text' placeholder='搜索表格... (Esc)' oninput='filterCsvTable(this.value)' onkeydown='handleCsvFilterKey(event)' />
                            <button id='csv-clear-search' class='btn-clear-search' onclick='clearCsvFilter()' title='清空过滤' style='display:none;'>" + IconClose + @"</button>
                        </div>
                        <span id='csv-stats' class='stats-tag csv-stats-badge'></span>
                    </div>";
                toolbarButtons = @"
                    <button class='btn' onclick=""postAct('CSV_ALIGN')"" title='按列宽等宽对齐 (Ctrl+Alt+F)'>" + IconAlign + @"<span>对齐</span></button>
                    " + BuildEditButton(DocFormat.Csv) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='表格操作、分隔符与格式转换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("表格操作") + @"
                                <button class='dropdown-item' onclick='addCsvRow()'><span class='item-icon icon-csv'>" + IconPlus + @"</span><div class='item-content'><span class='item-title'>添加新行</span><span class='item-subtitle'>在表格末尾追加空白数据行</span></div><span class='item-action-tag'>编辑</span></button>
                                <button class='dropdown-item' onclick='copyCsvAsTable()'><span class='item-icon icon-csv'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制整表数据</span><span class='item-subtitle'>制表符分隔，可直接粘贴至 Excel/WPS</span></div><span class='item-action-tag'>复制</span></button>
                                " + BuildDropdownItem("CSV_MINIFY", "icon-csv", IconCompress, "紧凑压缩 CSV", "去除单元格外围多余对齐空格", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("替换分隔符") + @"
                                " + BuildDropdownItem("CSV_REPLACE_DELIM:,", "icon-csv", IconCsv, "转为逗号 (,) 分隔", "标准逗号表格 CSV 格式", "转换") + @"
                                " + BuildDropdownItem("CSV_REPLACE_DELIM:\\t", "icon-csv", IconCsv, "转为制表符 (Tab) 分隔", "制表符分隔 TSV 格式", "转换") + @"
                                " + BuildDropdownItem("CSV_REPLACE_DELIM:;", "icon-csv", IconCsv, "转为分号 (;) 分隔", "欧洲区域常用表格格式", "转换") + @"
                                " + BuildDropdownItem("CSV_REPLACE_DELIM:|", "icon-csv", IconCsv, "转为竖线 (|) 分隔", "管道字符表格格式", "转换") + @"
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("文档数据转换") + @"
                                " + BuildDropdownItem("CSV_TO_JSON", "icon-json", IconJson, "转换 CSV &rarr; JSON 数据", "将表格序列化为结构化对象数组", "写入") + @"
                                " + BuildDropdownItem("CSV_TO_MD", "icon-md", IconMarkdown, "转换 CSV &rarr; Markdown 表格", "转为标准 GitHub 风格管道表格", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Csv) + @"
                        </div>
                    </div>";
                string rowsLiteral = SafeEmbedJson(JsonSerializer.Serialize(rows));
                bodyContent = @"
                    <div id='csv-root' class='csv-container'></div>
                    <script>window.__CSV_ROWS__ = " + rowsLiteral + @"; window.__CSV_DELIM__ = " + JsonSerializer.Serialize(delim.ToString()) + @";</script>";
            }
            else if (det.Format == DocFormat.Svg)
            {
                topbarLeftExtras = BuildPalettePopoverHtml("svg") +
                    BuildCompactZoomControls("zoomSvg", "fitSvgToViewport", "svg-zoom-tag") +
                    "<span id='svg-dim-tag' class='stats-tag topbar-dim-tag'>自适应</span>";
                toolbarButtons = @"
                    <button class='btn' onclick=""exportSvgAsPng()"" title='导出 2x 超清 PNG'>" + IconExport + @"<span>导出 PNG</span></button>
                    " + BuildEditButton(DocFormat.Svg) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='矢量工具与视图切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("矢量图形工具") + @"
                                " + BuildDropdownItem("SVG_BEAUTIFY", "icon-svg", IconSparkles, "规范化格式化 SVG (Ctrl+Alt+F)", "自动缩进与标签换行排版", "写入") + @"
                                <button class='dropdown-item' onclick='copySvgDataUri()'><span class='item-icon icon-svg'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制 Data URI</span><span class='item-subtitle'>可直接嵌入 HTML / CSS 的矢量链接</span></div><span class='item-action-tag'>复制</span></button>
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Svg) + @"
                        </div>
                    </div>";
                string rawSvgLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <div class='svg-viewport bg-none' id='svg-viewport' onwheel='handleSvgWheel(event)' onmousedown='startSvgPan(event)'>
                        <div id='svg-canvas' class='svg-canvas'>" + (doc.Content ?? "") + @"</div>
                    </div>
                    <script>window.__RAW_SVG__ = " + rawSvgLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Yaml)
            {
                topbarLeftExtras = @"
                    <div class='topbar-search-wrap'>
                        <input id='json-filter' type='text' placeholder='搜索配置键或值...' oninput='filterJsonTree(this.value)' />
                        <span id='json-stats' class='stats-tag'></span>
                    </div>";
                toolbarButtons = @"
                    <button class='btn btn-icon-only' onclick='expandAllJson()' title='全部展开'>" + IconExpand + @"</button>
                    <button class='btn btn-icon-only' onclick='collapseAllJson()' title='全部折叠'>" + IconCollapse + @"</button>
                    <button class='btn' onclick=""beautifyYaml()"" title=""美化当前 YAML 缩进 (Ctrl+Alt+F)"">" + IconSparkles + @"<span>美化</span></button>
                    " + BuildEditButton(DocFormat.Yaml) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='更多操作、转换与视图切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("YAML 工具") + @"
                                <button class='dropdown-item active' id='btn-toggle-types' onclick='toggleJsonTypes()'><span class='item-icon icon-yaml'>" + IconTag + @"</span><div class='item-content'><span class='item-title'>切换数据类型徽章</span><span class='item-subtitle'>显示或隐藏数据类型标签</span></div><span class='item-action-tag' id='types-action-tag'>已显示</span></button>
                                <button class='dropdown-item' onclick='copyFormattedYamlJson()'><span class='item-icon icon-json'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制为 JSON</span><span class='item-subtitle'>序列化为格式化 JSON 复制到剪贴板</span></div><span class='item-action-tag'>复制</span></button>
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("文档数据转换") + @"
                                " + BuildDropdownItem("YAML_TO_JSON", "icon-json", IconJson, "转换 YAML &rarr; JSON", "将配置数据转为标准 JSON 树", "写入") + @"
                                " + BuildDropdownItem("YAML_TO_CSV", "icon-csv", IconCsv, "转换 YAML &rarr; CSV", "将对象数组转为标准逗号表格", "写入") + @"
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Yaml) + @"
                        </div>
                    </div>";
                string rawYamlLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <div id='yaml-root' class='json-container'></div>
                    <script>window.__RAW_YAML__ = " + rawYamlLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Mermaid)
            {
                topbarLeftExtras = BuildPalettePopoverHtml("mermaid") +
                    BuildCompactZoomControls("zoomMermaid", "fitMermaidToViewport", "mermaid-zoom-tag");
                toolbarButtons = @"
                    <button class='btn' onclick=""exportMermaidPng()"" title='导出 2x 高清 PNG'>" + IconExport + @"<span>导出 PNG</span></button>
                    " + BuildEditButton(DocFormat.Mermaid) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='图表工具与视图切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("图表导出") + @"
                                <button class='dropdown-item' onclick='copyMermaidSvg()'><span class='item-icon icon-mermaid'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制矢量 SVG</span><span class='item-subtitle'>复制当前架构图原始 SVG 源码</span></div><span class='item-action-tag'>复制</span></button>
                            </div>
                            " + DropdownDivider + @"
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Mermaid) + @"
                        </div>
                    </div>";
                string rawMermaidLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <div class='svg-viewport mermaid-viewport' id='mermaid-viewport' onwheel='handleMermaidWheel(event)' onmousedown='startMermaidPan(event)'>
                        <div id='mermaid-loading-state' class='omni-loading-placeholder'>
                            <div class='loading-radar-ring'></div>
                            <div class='loading-title'>正在智能解析与渲染矢量架构图...</div>
                            <div class='loading-sub'>基于 Mermaid 矢量引擎自动排版与自适应缩放</div>
                        </div>
                        <div id='mermaid-canvas' class='mermaid-canvas'>
                            <div class='mermaid' id='mermaid-root'>" + WebUtility.HtmlEncode(doc.Content ?? "") + @"</div>
                        </div>
                    </div>
                    <script>window.__RAW_MERMAID__ = " + rawMermaidLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Html)
            {
                topbarLeftExtras = @"
                    <div class='dropdown' id='html-res-dropdown'>
                        <button class='btn-pill btn-dropdown' id='btn-html-res-select' title='切换视口分辨率与设备规格'>
                            " + IconDeviceDesktop + @"<span id='html-res-select-text'>1080p</span> " + IconChevronDown + @"
                        </button>
                        <div class='dropdown-menu dropdown-menu-left'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("标准显示分辨率") + @"
                                <button class='dropdown-item' onclick=""setHtmlResolution(1920, 1080, '1080p', false)"">
                                    <span class='item-icon icon-html'>" + IconDeviceDesktop + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>1080p (推荐默认)</span>
                                        <span class='item-subtitle'>1920 &times; 1080 · 全高清 FHD</span>
                                    </div>
                                    <span class='item-action-tag'>16:9</span>
                                </button>
                                <button class='dropdown-item' onclick=""setHtmlResolution(1280, 720, '720p', false)"">
                                    <span class='item-icon icon-html'>" + IconDeviceDesktop + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>720p</span>
                                        <span class='item-subtitle'>1280 &times; 720 · 高清 HD</span>
                                    </div>
                                    <span class='item-action-tag'>16:9</span>
                                </button>
                                <button class='dropdown-item' onclick=""setHtmlResolution(2560, 1440, '2K', false)"">
                                    <span class='item-icon icon-html'>" + IconDeviceDesktop + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>2K (QHD)</span>
                                        <span class='item-subtitle'>2560 &times; 1440 · 视网膜 2K</span>
                                    </div>
                                    <span class='item-action-tag'>16:9</span>
                                </button>
                                <button class='dropdown-item' onclick=""setHtmlResolution(3840, 2160, '4K', false)"">
                                    <span class='item-icon icon-html'>" + IconDeviceDesktop + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>4K (UHD)</span>
                                        <span class='item-subtitle'>3840 &times; 2160 · 4K 超高清</span>
                                    </div>
                                    <span class='item-action-tag'>16:9</span>
                                </button>
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("移动与平板设备") + @"
                                <button class='dropdown-item' onclick=""setHtmlResolution(390, 844, '手机', true)"">
                                    <span class='item-icon icon-html'>" + IconDeviceMobile + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>手机移动端 (支持横竖屏)</span>
                                        <span class='item-subtitle'>390 &times; 844 · 主流智能手机</span>
                                    </div>
                                    <span class='item-action-tag'>手机</span>
                                </button>
                                <button class='dropdown-item' onclick=""setHtmlResolution(768, 1024, '平板', true)"">
                                    <span class='item-icon icon-html'>" + IconDeviceTablet + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>iPad / 平板视口</span>
                                        <span class='item-subtitle'>768 &times; 1024 · 平板电脑</span>
                                    </div>
                                    <span class='item-action-tag'>平板</span>
                                </button>
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("全宽与自定义") + @"
                                <button class='dropdown-item' onclick=""setHtmlResolution(0, 0, '全宽', false)"">
                                    <span class='item-icon icon-html'>" + IconMaximize + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>桌面全宽视口</span>
                                        <span class='item-subtitle'>100% 充满视口沙箱</span>
                                    </div>
                                    <span class='item-action-tag'>100%</span>
                                </button>
                                <button class='dropdown-item' onclick=""openHtmlCustomResModal()"">
                                    <span class='item-icon icon-html'>" + IconSparkles + @"</span>
                                    <div class='item-content'>
                                        <span class='item-title'>自定义分辨率...</span>
                                        <span class='item-subtitle'>自由设定任意宽 &times; 高像素</span>
                                    </div>
                                    <span class='item-action-tag'>自定义</span>
                                </button>
                            </div>
                        </div>
                    </div>
                    <button class='btn-pill btn-icon-pill' id='btn-html-rotate' onclick='toggleHtmlOrientation()' title='横竖屏切换'>" + IconRotate + @"</button>
                    <button class='btn-pill' id='btn-html-fit' onclick='toggleHtmlAutoFit()' title='切换等比适应与 1:1 真实像素'><span id='btn-fit-text'>等比适应</span></button>
                    <span id='html-zoom-tag' class='zoom-badge' title='当前显示缩放比例'>100%</span>
                    <button class='btn-pill btn-icon-pill' onclick='reloadHtmlPreview()' title='刷新 HTML 沙箱'>" + IconReset + @"</button>
                    <span id='html-mode-pill' style='display:none;'></span>
                    <span id='html-orient-pill' style='display:none;'></span>
                    <span id='html-dim-tag' style='display:none;'></span>";
                toolbarButtons = BuildEditButton(DocFormat.Html) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='视图模式切换'><span>视图</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            " + BuildUnifiedViewSwitchGroup(DocFormat.Html) + @"
                        </div>
                    </div>";
                string rawHtmlLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <div class='html-viewport-wrapper' id='html-viewport-wrapper'>
                        <div class='html-viewport-stage' id='html-viewport-stage'>
                            <div id='html-device-frame' class='html-device-frame'>
                                <iframe id='html-preview-frame' sandbox='allow-scripts allow-same-origin'></iframe>
                            </div>
                        </div>
                    </div>
                    <script>window.__RAW_HTML__ = " + rawHtmlLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Xml)
            {
                topbarLeftExtras = @"
                    <div class='xml-segmented-group'>
                        <button class='btn-pill active' id='btn-xml-mode-tree' onclick='switchXmlSubView(""tree"")' title='XML 交互结构树'>" + IconList + @"<span>结构树</span></button>
                        <button class='btn-pill' id='btn-xml-mode-grid' onclick='switchXmlSubView(""grid"")' title='表格透视视图'>" + IconCsv + @"<span>表格</span></button>
                        <button class='btn-pill' id='btn-xml-mode-json' onclick='switchXmlSubView(""json"")' title='转 JSON 视图'>" + IconJson + @"<span>JSON</span></button>
                    </div>
                    <div class='topbar-search-wrap'>
                        <div class='search-input-inner'>
                            " + IconSearch + @"
                            <input id='xml-filter' type='text' placeholder='搜索节点/属性...' oninput='filterXmlTree(this.value)' onkeydown='handleXmlSearchKey(event)' />
                            <button id='xml-clear-search' class='btn-clear-search' onclick='clearXmlFilter()' title='清空过滤' style='display:none;'>" + IconClose + @"</button>
                        </div>
                        <span id='xml-stats' class='stats-tag'></span>
                    </div>";
                toolbarButtons = @"
                    <button class='btn' onclick=""postAct('XML_BEAUTIFY')"" title=""按 2 空格美化缩进 (Ctrl+Alt+F)"">" + IconSparkles + @"<span>美化</span></button>
                    " + BuildEditButton(DocFormat.Xml) + @"
                    <div class='dropdown'>
                        <button class='btn btn-dropdown' title='XML 视图选项与格式切换'><span>更多</span> " + IconChevronDown + @"</button>
                        <div class='dropdown-menu'>
                            <div class='dropdown-group'>
                                " + BuildDropdownHeader("XML 树显示与操作") + @"
                                <button class='dropdown-item' id='btn-toggle-types' onclick='toggleXmlAttributes()'><span class='item-icon icon-xml'>" + IconTag + @"</span><div class='item-content'><span class='item-title' id='txt-attr-mode'>属性徽章</span><span class='item-subtitle'>切换属性展示模式 (徽章/内联/隐藏)</span></div><span class='item-action-tag'>切换</span></button>
                                <button class='dropdown-item' id='btn-toggle-closing-tags' onclick='toggleXmlClosingTags()'><span class='item-icon icon-xml'>" + IconCode + @"</span><div class='item-content'><span class='item-title' id='txt-closing-tags-mode'>显示闭合行</span><span class='item-subtitle'>按需显示或隐藏 &lt;/tag&gt; 闭合标签行</span></div><span class='item-action-tag'>切换</span></button>
                                " + BuildDropdownAction("expandXmlToDepth(1)", "icon-xml", IconExpand, "展开至第 1 级 (根子节点)", "仅展开根元素下的直接子节点", "1级") + @"
                                " + BuildDropdownAction("expandXmlToDepth(2)", "icon-xml", IconExpand, "展开至第 2 级 (二级分类)", "展开至第二层结构节点", "2级") + @"
                                " + BuildDropdownAction("expandXmlToDepth(3)", "icon-xml", IconExpand, "展开至第 3 级 (三级数据)", "展开至第三层数据明细", "3级") + @"
                                " + BuildDropdownAction("expandAllXml()", "icon-xml", IconExpand, "全部展开", "展开 XML 树所有层级节点", "展开") + @"
                                " + BuildDropdownAction("collapseAllXml()", "icon-xml", IconCollapse, "全部折叠", "折叠至顶层根节点", "折叠") + @"
                                <button class='dropdown-item' onclick='copyFormattedXml()'><span class='item-icon icon-xml'>" + IconCopy + @"</span><div class='item-content'><span class='item-title'>复制格式化 XML</span><span class='item-subtitle'>复制规范 2 空格缩进 XML 源码</span></div><span class='item-action-tag'>复制</span></button>
                            </div>
                            " + DropdownDivider + @"
                            <div class='dropdown-group'>
                                " + BuildUnifiedViewSwitchGroup(DocFormat.Xml) + @"
                            </div>
                        </div>
                    </div>";
                string rawXmlLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                bodyContent = @"
                    <!-- 实时 XPath 面包屑导航条 -->
                    <div class='xml-breadcrumb-bar' id='xml-breadcrumb-bar'>
                        <div class='breadcrumb-label'>XPath:</div>
                        <div class='xml-breadcrumbs' id='xml-breadcrumbs'>
                            <span class='crumb-item active' onclick='jumpToXmlPath([])'>/</span>
                        </div>
                        <div class='breadcrumb-actions'>
                            <button class='btn-crumb-tool' onclick='copyActiveXPath()' title='复制当前绝对 XPath 路径'>" + IconCopy + @"<span>复制 XPath</span></button>
                            <button class='btn-crumb-tool' onclick='copyActiveNodeXml()' title='复制当前节点的完整 XML 片段'>" + IconCode + @"<span>复制节点</span></button>
                        </div>
                    </div>
                    <!-- 主容器：树状视图 -->
                    <div id='xml-tree-wrap' class='xml-view-container active'>
                        <div id='xml-root' class='xml-container modern-tree badge-attrs'></div>
                    </div>
                    <!-- 表格透视视图 (Data Grid) -->
                    <div id='xml-grid-wrap' class='xml-view-container' style='display:none;'>
                        <div class='xml-grid-toolbar' id='xml-grid-toolbar'>
                            <div class='grid-select-group'>
                                <span class='grid-select-label'>表格实体：</span>
                                <select id='xml-grid-selector' class='grid-select-box' onchange='renderXmlSelectedGrid(this.value)'></select>
                            </div>
                            <div class='grid-stats-group'>
                                <span id='xml-grid-stats' class='stats-tag'></span>
                                <button class='btn-pill' onclick='exportXmlGridAsCsv()' title='将此表格导出/复制为制表符表格数据 (可直接粘贴至 Excel/WPS)'>" + IconExport + @"<span>复制表格 (Excel)</span></button>
                            </div>
                        </div>
                        <div class='xml-hint-banner' id='xml-grid-hint-banner'>
                            <span class='hint-icon'>" + IconGrid + @"</span>
                            <span class='hint-text'>表格透视自动提取 XML 中的重复数据集合（如记录、列表项），支持表头单击升降序排序与双击复制单元格</span>
                        </div>
                        <div id='xml-grid-content' class='csv-container xml-grid-content'></div>
                    </div>
                    <!-- 标准 JSON 转换视图 -->
                    <div id='xml-json-wrap' class='xml-view-container' style='display:none;'>
                        <div class='xml-json-toolbar'>
                            <div class='toolbar-group'>
                                <div class='xml-segmented-group'>
                                    <button class='btn-pill active' id='btn-json-view-code' onclick='switchXmlJsonSubMode(""code"")' title='格式化 JSON 源码视图（带语法高亮）'>" + IconCode + @"<span>JSON 代码</span></button>
                                    <button class='btn-pill' id='btn-json-view-tree' onclick='switchXmlJsonSubMode(""tree"")' title='JSON 交互折叠树状视图'>" + IconList + @"<span>JSON 树</span></button>
                                </div>
                            </div>
                            <div class='grid-stats-group'>
                                <span id='xml-json-stats' class='stats-tag'></span>
                                <button class='btn-pill primary' onclick='copyXmlAsJson()' title='复制转换后的完整标准 JSON 格式文本'>" + IconCopy + @"<span>复制 JSON 数据</span></button>
                            </div>
                        </div>
                        <div class='xml-hint-banner'>
                            <span class='hint-icon'>⚡</span>
                            <span class='hint-text'>遵循现代标准模型：100% 完整保留根节点，自动推断数值与布尔类型，与原始 XML 层次精准对齐</span>
                        </div>
                        <div id='xml-json-code-view' class='xml-json-code-container active'>
                            <pre class='xml-json-pre'><code id='xml-json-code-content' class='language-json'></code></pre>
                        </div>
                        <div id='xml-json-tree-view' class='json-container xml-json-content' style='display:none;'></div>
                    </div>
                    <script>window.__RAW_XML__ = " + rawXmlLiteral + @";</script>";
            }
            else if (det.Format == DocFormat.Code)
            {
                string lang = !string.IsNullOrEmpty(det.DetectedLanguage) ? det.DetectedLanguage : MultiFormatDetector.GetLanguageForExtension(doc.Extension);
                int lineCount = (doc.Content ?? "").Split('\n').Length;
                int charCount = (doc.Content ?? "").Length;
                string rawCodeLiteral = SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""));
                string safeCode = WebUtility.HtmlEncode(doc.Content ?? "");
                bodyContent = BuildSilentModeView(
                    IconCode,
                    "源码免渲染静默模式 (" + lang.ToUpperInvariant() + ")",
                    "Notepad++ 已原生提供代码高亮与编辑，右侧预览保持零开销静默。<br/>开启【⚡ 自动收折】后，打开源码/脚本文件将自动隐藏侧边栏。",
                    lineCount, charCount, DocFormat.Code, out topbarLeftExtras, out toolbarButtons) + @"
                    <div class='code-viewer-container' id='code-viewer-root' style='display:none;'>
                        <pre><code class='language-" + lang + @"'>" + safeCode + @"</code></pre>
                    </div>
                    <script>
                        window.__RAW_CODE__ = " + rawCodeLiteral + @";
                        window.__CODE_LANG__ = " + JsonSerializer.Serialize(lang) + @";
                    </script>";
            }
            else
            {
                int lineCount = (doc.Content ?? "").Split('\n').Length;
                int charCount = (doc.Content ?? "").Length;
                bodyContent = BuildSilentModeView(
                    IconEmptyDoc,
                    "纯文本静默模式",
                    "当前文档为纯文本或未识别格式，侧边栏已自动保持轻量静默。<br/>如需强制渲染，可点击右上角【指定预览】选择目标格式。",
                    lineCount, charCount, DocFormat.Unknown, out topbarLeftExtras, out toolbarButtons);
            }
            string editToolbarButtons;
            if (det.Format == DocFormat.Csv)
            {
                editToolbarButtons = @"
                    <button class='btn btn-sm' onclick='addCsvRow()' title='在表格末尾添加新行'>" + IconPlus + @"<span>添加新行</span></button>
                    <button class='btn btn-sm' onclick='openCsvDelimModal()' title='替换分隔符'>" + IconReplace + @"<span>替换分隔符</span></button>
                    <button class='btn primary btn-sm' id='btn-save-edit' onclick='saveAndExitEditMode()' title='保存修改并写回源文件 (Ctrl+S)'>" + IconCheck + @"<span>保存 (Ctrl+S)</span></button>
                    <button class='btn btn-sm' onclick='cancelEditMode()' title='放弃修改并返回预览 (Esc)'>" + IconClose + @"<span>取消</span></button>";
            }
            else
            {
                editToolbarButtons = @"
                    <button class='btn primary btn-sm' id='btn-save-edit' onclick='saveAndExitEditMode()' title='保存修改并写回源文件 (Ctrl+S)'>" + IconCheck + @"<span>保存 (Ctrl+S)</span></button>
                    <button class='btn btn-sm' onclick='cancelEditMode()' title='放弃修改并返回预览 (Esc)'>" + IconClose + @"<span>取消</span></button>";
            }

            string assetOrigin = "https://omni.assets";
            string assetsRoot = ResolveAssetsDirectory();
            bool hasOfflineVendor = useExternalAssets && !string.IsNullOrEmpty(assetsRoot) && Directory.Exists(Path.Combine(assetsRoot, "vendor"));
            string katexBase = hasOfflineVendor ? (assetOrigin + "/vendor/katex") : "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist";
            string hljsBase = hasOfflineVendor ? (assetOrigin + "/vendor/hljs") : "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build";
            string hljsStyleBase = hasOfflineVendor ? (assetOrigin + "/vendor/hljs") : "https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles";
            string jsYamlUrl = hasOfflineVendor ? (assetOrigin + "/vendor/js-yaml.min.js") : "https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.min.js";
            string mermaidUrl = hasOfflineVendor ? (assetOrigin + "/vendor/mermaid.min.js") : "https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js";

            var cdnHead = new StringBuilder();
            if (det.Format == DocFormat.Markdown)
            {
                cdnHead.Append("    <link rel='stylesheet' href='" + katexBase + "/katex.min.css' media='print' onload=\"this.media='all'\" onerror='this.onerror=null;'>\n");
                cdnHead.Append("    <script async src='" + katexBase + "/katex.min.js' onload='if (window.renderMathBlocks) renderMathBlocks(); if (window.enhanceMarkdownImages) enhanceMarkdownImages();'></script>\n");
                string hljsThemeCss = isDarkMode ? "github-dark.min.css" : "github.min.css";
                cdnHead.Append("    <link rel='stylesheet' href='" + hljsStyleBase + "/" + hljsThemeCss + "' media='print' onload=\"this.media='all'\" onerror='this.onerror=null;'>\n");
                cdnHead.Append("    <script async src='" + hljsBase + "/highlight.min.js' onload='if (window.enhanceCodeBlocks) enhanceCodeBlocks();'></script>\n");
                if (doc.Content != null && doc.Content.IndexOf("mermaid", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    cdnHead.Append("    <script async src='" + mermaidUrl + "' onload='if (window.renderEnhancements) renderEnhancements();'></script>\n");
                }
            }
            else if (det.Format == DocFormat.Mermaid)
            {
                cdnHead.Append("    <script async src='" + mermaidUrl + "' onload='if (window.initMermaidView) initMermaidView(true);'></script>\n");
            }
            else if (det.Format == DocFormat.Yaml)
            {
                cdnHead.Append("    <script async src='" + jsYamlUrl + "' onload='if (window.initYamlView) initYamlView();'></script>\n");
            }
            else if (det.Format == DocFormat.Code)
            {
                string hljsThemeCssCode = isDarkMode ? "github-dark.min.css" : "github.min.css";
                cdnHead.Append("    <link rel='stylesheet' href='" + hljsStyleBase + "/" + hljsThemeCssCode + "' media='print' onload=\"this.media='all'\" onerror='this.onerror=null;'>\n");
                cdnHead.Append("    <script async src='" + hljsBase + "/highlight.min.js' onload='if (window.enhanceCodeBlocks) enhanceCodeBlocks();'></script>\n");
            }

            bool canUseExternalCore = useExternalAssets && !string.IsNullOrEmpty(assetsRoot);
            if (!canUseExternalCore)
            {
                EnsureInlineAssetsLoaded();
            }

            int estimatedCap = (canUseExternalCore ? 16384 : 420000) + bodyContent.Length + ((doc.Content != null ? doc.Content.Length : 0) * 2);
            var sb = new StringBuilder(estimatedCap);
            sb.Append(@"<!DOCTYPE html>
<html lang='zh-CN'>
<head>
    <meta charset='utf-8'>
    <meta name='viewport' content='width=device-width, initial-scale=1.0'>
    ").Append(baseTag).Append(@"
").Append(cdnHead.ToString());
            if (canUseExternalCore)
            {
                sb.Append("    <link rel='stylesheet' href='" + assetOrigin + "/omniview.css'>\n");
            }
            else
            {
                sb.Append("    <style>\n").Append(_cachedCss).Append("\n    </style>\n");
            }
            sb.Append(@"</head>
<body class='").Append(darkModeClass).Append(" ").Append(formatClass).Append(@"'>
    <div class='topbar' id='omni-topbar'>
        <div id='top-loader' class='top-loader'><div class='top-loader-bar'></div></div>
        <div class='topbar-left'>
            <span class='badge ").Append(badgeClass).Append(@"' id='topbar-badge' title='").Append(safeReason).Append(@"'><span class='pulse-dot' id='pulse-dot'><span class='radar-ring'></span></span><span id='badge-text'>").Append(fmtBadge).Append(" | ").Append(statusTag).Append(@"</span></span>
            ").Append(topbarLeftExtras).Append(@"
        </div>
        <div class='actions'>
            <div class='preview-actions' id='preview-actions'>").Append(toolbarButtons).Append(BuildAutoCollapseButton(autoCollapseEnabled)).Append(BuildFullscreenButton()).Append(@"</div>
            <div class='edit-actions' id='edit-actions'>").Append(editToolbarButtons).Append(@"</div>
        </div>
    </div>
    <div id='zen-exit-pill' class='zen-exit-pill' onclick='toggleZenFullscreen(false)' title='退出全屏 (Esc / F11)'>
        ").Append(IconMinimize).Append(@"<span>退出全屏</span>
    </div>
    <div id='recognition-hud' class='recognition-hud'>
        <div class='hud-radar-halo'><span class='hud-radar-core'></span><span class='hud-radar-ring'></span></div>
        <span id='recognition-hud-text' class='hud-text'>智能识别数据中...</span>
    </div>
    <div id='omni-global-loading' class='omni-global-loading'>
        <div class='loading-box'>
            <div class='loading-spinner-orbit'>
                <div class='spinner-ring'></div>
                <div class='spinner-ring-inner'></div>
                <div class='spinner-dot'></div>
            </div>
            <div class='global-loading-title' id='global-loading-title'>").Append(loadingTitle).Append(@"</div>
            <div class='global-loading-sub' id='global-loading-sub'>").Append(loadingSub).Append(@"</div>
        </div>
    </div>
    ").Append(bodyContent).Append(@"
    <div id='toast-container' class='toast-bubble'>已复制到剪贴板</div>
    <div id='csv-delim-modal' class='modal-backdrop' style='display:none;' onclick='if(event.target===this)closeCsvDelimModal()'>
        <div class='modal-dialog delim-modal-dialog'>
            <div class='modal-header'>
                <div class='modal-title-group'>
                    <span class='modal-icon'>").Append(IconReplace).Append(@"</span>
                    <span class='modal-title'>替换表格分隔符</span>
                </div>
                <button class='btn-modal-close' onclick='closeCsvDelimModal()' title='关闭 (Esc)'>").Append(IconClose).Append(@"</button>
            </div>
            <div class='modal-body'>
                <div class='delim-status-bar'>
                    <span class='delim-status-label'>当前检测到的分隔符：</span>
                    <span id='delim-current-badge' class='delim-current-badge'>逗号 ( , )</span>
                </div>
                <div class='delim-options-list delim-presets'>
                    <div class='delim-card' id='delim-card-comma' data-delim=',' onclick=""selectDelimPreset(',')"" role='button' tabindex='0'>
                        <span class='delim-radio-dot'></span>
                        <span class='delim-char'>,</span>
                        <div class='delim-card-text'>
                            <span class='delim-name'>逗号 (CSV)</span>
                            <span class='delim-hint'>标准逗号分隔 (Comma-Separated Values)</span>
                        </div>
                    </div>
                    <div class='delim-card' id='delim-card-tab' data-delim='\t' onclick=""selectDelimPreset('\t')"" role='button' tabindex='0'>
                        <span class='delim-radio-dot'></span>
                        <span class='delim-char'>⇥</span>
                        <div class='delim-card-text'>
                            <span class='delim-name'>制表符 (TSV)</span>
                            <span class='delim-hint'>Tab 分隔，便于与 Excel 表格互粘复制</span>
                        </div>
                    </div>
                    <div class='delim-card' id='delim-card-semi' data-delim=';' onclick=""selectDelimPreset(';')"" role='button' tabindex='0'>
                        <span class='delim-radio-dot'></span>
                        <span class='delim-char'>;</span>
                        <div class='delim-card-text'>
                            <span class='delim-name'>分号 (Semicolon)</span>
                            <span class='delim-hint'>欧洲常用格式，适用于字段值内含逗号时</span>
                        </div>
                    </div>
                    <div class='delim-card' id='delim-card-pipe' data-delim='|' onclick=""selectDelimPreset('|')"" role='button' tabindex='0'>
                        <span class='delim-radio-dot'></span>
                        <span class='delim-char'>|</span>
                        <div class='delim-card-text'>
                            <span class='delim-name'>竖线 (Pipe)</span>
                            <span class='delim-hint'>通用 DSV 格式，适用于 Markdown 表格与结构化日志</span>
                        </div>
                    </div>
                    <div class='delim-card delim-custom-card' id='delim-btn-custom' onclick='selectCustomDelimCard()' role='button' tabindex='0'>
                        <span class='delim-radio-dot'></span>
                        <span class='delim-char' id='delim-custom-char-preview'>?</span>
                        <div class='delim-card-text' style='flex:1;'>
                            <span class='delim-name'>自定义单字符分隔符</span>
                            <span class='delim-hint'>输入任意非空白字符（如 ^, ~, #, : 等）</span>
                        </div>
                        <input type='text' id='csv-custom-delim-input' class='delim-custom-input' maxlength='1' placeholder='输入' onfocus='selectCustomDelimCard()' oninput='onCustomDelimInput(this.value)' />
                    </div>
                </div>
            </div>
            <div class='modal-footer'>
                <button class='btn' onclick='closeCsvDelimModal()'>取消</button>
                <button class='btn primary' onclick='applyCsvDelimChange()'>").Append(IconCheck).Append(@"<span>确认替换</span></button>
            </div>
        </div>
    </div>
    <div id='html-custom-res-modal' class='modal-backdrop' style='display:none;' onclick='if(event.target===this)closeHtmlCustomResModal()'>
        <div class='modal-dialog' style='max-width: 440px;'>
            <div class='modal-header'>
                <div class='modal-title-group'>
                    <span class='modal-icon'>").Append(IconSparkles).Append(@"</span>
                    <span class='modal-title'>自定义视口分辨率</span>
                </div>
                <button class='btn-modal-close' onclick='closeHtmlCustomResModal()' title='关闭 (Esc)'>").Append(IconClose).Append(@"</button>
            </div>
            <div class='modal-body'>
                <div class='res-input-row'>
                    <div class='res-input-group'>
                        <label for='html-custom-w-input'>视口宽度 (Width)</label>
                        <div class='res-input-box'>
                            <input type='number' id='html-custom-w-input' min='100' max='8000' placeholder='1920' />
                            <span class='res-input-unit'>px</span>
                        </div>
                    </div>
                    <div class='res-input-group'>
                        <label for='html-custom-h-input'>视口高度 (Height)</label>
                        <div class='res-input-box'>
                            <input type='number' id='html-custom-h-input' min='100' max='8000' placeholder='1080' />
                            <span class='res-input-unit'>px</span>
                        </div>
                    </div>
                </div>
                <div style='margin-top: 6px;'>
                    <span class='delim-status-label' style='display:block; margin-bottom: 6px;'>常用规格快捷预设：</span>
                    <div class='res-preset-chips'>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(1280, 720, false)'>720p (1280&times;720)</button>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(1920, 1080, false)'>1080p (1920&times;1080)</button>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(2560, 1440, false)'>2K (2560&times;1440)</button>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(3840, 2160, false)'>4K (3840&times;2160)</button>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(390, 844, true)'>iPhone 14/15 (390&times;844)</button>
                        <button type='button' class='res-chip' onclick='applyPresetCustomRes(768, 1024, true)'>iPad (768&times;1024)</button>
                    </div>
                </div>
                <label class='res-checkbox-row'>
                    <input type='checkbox' id='html-custom-mobile-cb' />
                    <span>启用移动端/真机边框外观展示</span>
                </label>
            </div>
            <div class='modal-footer'>
                <button class='btn' onclick='closeHtmlCustomResModal()'>取消</button>
                <button class='btn primary' onclick='confirmCustomResolution()'>").Append(IconCheck).Append(@"<span>确认应用</span></button>
            </div>
        </div>
    </div>
    <div id='omni-viewport-editor' class='omni-viewport-editor'>
        <div class='editor-subbar'>
            <div class='editor-subbar-tools' id='editor-subbar-tools'></div>
            <div class='editor-subbar-info' id='editor-subbar-info'>
                <button class='btn-pill btn-mini primary' id='btn-editor-focus-npp' onclick='focusInNotepadPlusPlus()' title='直接回到 Notepad++ 主编辑器光标处编辑'>Notepad++ 编辑</button>
                <button class='btn-pill btn-mini' id='btn-editor-layout-toggle' onclick='toggleEditorSplitLayout()' title='切换分栏联动与全屏视图'>全屏沉浸</button>
                <span id='editor-pos-info'>第 1 行, 第 1 列</span>
            </div>
        </div>
        <div class='editor-main-area'>
            <div class='editor-gutter' id='editor-gutter'>1</div>
            <textarea id='omni-editor-textarea' class='omni-editor-textarea' spellcheck='false' placeholder='在此编辑内容...' oninput='onEditorTextareaInput(this.value)' onscroll='syncEditorGutterScroll()' onkeydown='handleEditorKeydown(event)'></textarea>
        </div>
        <div class='editor-status-bar'>
            <div class='editor-status-left'>
                <span id='editor-char-count'>0 行, 0 字符</span>
            </div>
            <div class='editor-status-right'>
                <span id='editor-validation-tag' class='editor-validation-tag valid'>✓ 语法有效</span>
            </div>
        </div>
    </div>

");
    sb.Append(@"    <script>
        window.__RAW_DOC_CONTENT__ = ").Append(SafeEmbedJson(JsonSerializer.Serialize(doc.Content ?? ""))).Append(@";
        window.__DOC_FORMAT__ = ").Append(JsonSerializer.Serialize(det.Format.ToString().ToLowerInvariant())).Append(@";
        window.__OMNI_ICONS__ = {
            sparkles: ").Append(JsonSerializer.Serialize(IconSparkles)).Append(@",
            compress: ").Append(JsonSerializer.Serialize(IconCompress)).Append(@",
            copy: ").Append(JsonSerializer.Serialize(IconCopy)).Append(@"
        };
    </script>
");
            if (canUseExternalCore)
            {
                sb.Append("    <script src='" + assetOrigin + "/omniview.js'></script>\n");
            }
            else
            {
                sb.Append("    <script>\n").Append(_cachedJs).Append("\n    </script>\n");
            }
            sb.Append(@"    <!-- OmniView 全功能 Markdown 图片画廊全屏灯箱 (OmniGallery / Lightbox) -->
    <div id='omni-lightbox' class='omni-lightbox' style='display: none;'>
        <div class='lb-backdrop' onclick='closeImageLightbox()'></div>
        <div class='lb-header'>
            <div class='lb-header-left'>
                <span class='lb-counter' id='lb-counter'>1 / 1</span>
                <span class='lb-title' id='lb-title'>图像大图预览</span>
            </div>
            <div class='lb-header-right'>
                <button class='lb-tool-btn' onclick='zoomLightboxImage(-0.25)' title='缩小 (- / 滚轮向下)'>
                    <svg width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><circle cx='11' cy='11' r='8'/><line x1='21' y1='21' x2='16.65' y2='16.65'/><line x1='8' y1='11' x2='14' y2='11'/></svg>
                </button>
                <span class='lb-zoom-text' id='lb-zoom-text' onclick='resetLightboxZoom()' title='点击还原 100% (快捷键 0)'>100%</span>
                <button class='lb-tool-btn' onclick='zoomLightboxImage(0.25)' title='放大 (+ / 滚轮向上)'>
                    <svg width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><circle cx='11' cy='11' r='8'/><line x1='21' y1='21' x2='16.65' y2='16.65'/><line x1='11' y1='8' x2='11' y2='14'/><line x1='8' y1='11' x2='14' y2='11'/></svg>
                </button>
                <button class='lb-tool-btn' onclick='toggleLightboxOriginalSize()' title='在自适应屏幕与原始尺寸 (1:1) 间切换'>
                    <svg width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><path d='M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'/><path d='M3 3v5h5'/></svg>
                </button>
                <div class='lb-divider'></div>
                <button class='lb-tool-btn lb-close-btn' onclick='closeImageLightbox()' title='关闭全屏展示 (ESC / 点击背景)'>
                    <svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5'><line x1='18' y1='6' x2='6' y2='18'/><line x1='6' y1='6' x2='18' y2='18'/></svg>
                </button>
            </div>
        </div>
        <button class='lb-nav-btn prev' id='lb-nav-prev' onclick='stepLightboxImage(-1)' title='上一张 (快捷键 ←)'>
            <svg width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5'><polyline points='15 18 9 12 15 6'/></svg>
        </button>
        <button class='lb-nav-btn next' id='lb-nav-next' onclick='stepLightboxImage(1)' title='下一张 (快捷键 →)'>
            <svg width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5'><polyline points='9 18 15 12 9 6'/></svg>
        </button>
        <div class='lb-stage' id='lb-stage' onwheel='handleLightboxWheel(event)' onmousedown='startLightboxDrag(event)'>
            <img id='lb-main-img' class='lb-main-img' src='' alt='' draggable='false' />
        </div>
        <div class='lb-toast' id='lb-toast'>100%</div>
    </div>
</body>
</html>");

            return sb.ToString();
        }
    }
}
