function postAct(act) { window.chrome.webview.postMessage(act); }

// ==================== SAFE STORAGE HELPER (防沙箱 SecurityError 降级内存存储) ====================
const SafeStorage = {
    _mem: {},
    getItem: function(key) {
        try {
            return (typeof window !== 'undefined' && window.localStorage) ? window.localStorage.getItem(key) : this._mem[key];
        } catch(e) {
            return this._mem[key] || null;
        }
    },
    setItem: function(key, val) {
        try {
            if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(key, String(val));
        } catch(e) {}
        this._mem[key] = String(val);
    }
};

// ==================== UNIVERSAL IN-PLACE EDIT MODE STATE MACHINE ====================
window.__isEditing = false;
window.__ORIGINAL_DOC_CONTENT__ = '';
window.__CSV_ROWS_BACKUP__ = null;

window.focusInNotepadPlusPlus = function() {
    const ta = document.getElementById('omni-editor-textarea');
    let line = 0;
    if (ta) {
        const textBeforeCaret = ta.value.substring(0, ta.selectionStart);
        line = (textBeforeCaret.match(/\n/g) || []).length;
    }
    if (window.__isEditing) window.cancelEditMode();
    postAct('JUMP_TO_LINE:' + line);
    showToast('已聚焦定位到 Notepad++ 原生编辑器');
};

window.toggleEditorSplitLayout = function() {
    const editorWrap = document.getElementById('omni-viewport-editor');
    const btn = document.getElementById('btn-editor-layout-toggle');
    if (!editorWrap) return;
    const isSplit = editorWrap.classList.toggle('split-drawer');
    if (btn) btn.textContent = isSplit ? '全屏沉浸' : '分栏联动';
    showToast(isSplit ? '已切换至分栏联动模式 (上方实时预览)' : '已切换至全屏沉浸编辑');
};

window.enterEditMode = function() {
    if (window.__isEditing) return;
    window.__isEditing = true;
    document.body.classList.add('is-editing-mode');

    const fmt = window.__DOC_FORMAT__;
    const badgeText = document.getElementById('badge-text');
    if (badgeText) badgeText.textContent = fmt.toUpperCase() + ' | 正在编辑';

    if (fmt === 'csv') {
        const root = document.getElementById('csv-root');
        if (root) root.classList.add('editing-mode');
        window.__CSV_ROWS_BACKUP__ = JSON.parse(JSON.stringify(window.__CSV_ROWS__ || []));
        renderCsvGrid();
        showToast('已进入表格编辑模式 (可直接点击编辑单元格，Ctrl+S 保存)');
        setTimeout(() => {
            const firstCell = document.querySelector('#csv-root tbody td[contenteditable="true"]');
            if (firstCell) firstCell.focus();
        }, 50);
        return;
    }

    if (fmt === 'html') {
        const iframe = document.getElementById('html-preview-frame');
        if (iframe && iframe.contentDocument) {
            window.__HTML_BACKUP__ = iframe.contentDocument.documentElement ? '<!DOCTYPE html>\n' + iframe.contentDocument.documentElement.outerHTML : (window.__RAW_HTML__ || '');
            try {
                iframe.contentDocument.designMode = 'on';
                let editStyle = iframe.contentDocument.getElementById('__omni_edit_style');
                if (!editStyle) {
                    editStyle = iframe.contentDocument.createElement('style');
                    editStyle.id = '__omni_edit_style';
                    editStyle.textContent = 'body { outline: 2px dashed rgba(37,99,235,0.45) !important; outline-offset: -2px; cursor: text !important; }';
                    iframe.contentDocument.head.appendChild(editStyle);
                }
                iframe.contentDocument.addEventListener('keydown', (e) => {
                    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
                        e.preventDefault(); window.saveAndExitEditMode();
                    } else if (e.key === 'Escape') {
                        e.preventDefault(); window.cancelEditMode();
                    }
                });
            } catch(e) {}
            showToast('已进入 HTML 所见即所得编辑 (直接点击网页文本修改，Ctrl+S 保存)');
            return;
        }
    }

    if (fmt === 'svg') {
        const canvas = document.getElementById('svg-canvas');
        if (canvas) {
            window.__SVG_BACKUP__ = canvas.innerHTML;
            canvas.classList.add('svg-editing-active');
            showToast('已进入 SVG 画布直编 (双击文字就地编辑，点击图形改色，Ctrl+S 保存)');
            return;
        }
    }

    if (fmt === 'code') {
        const codeEl = document.querySelector('#code-viewer-root code');
        if (codeEl) {
            window.__CODE_BACKUP__ = window.__RAW_CODE__ || '';
            codeEl.setAttribute('contenteditable', 'true');
            codeEl.setAttribute('spellcheck', 'false');
            codeEl.classList.add('code-in-place-active');
            codeEl.focus();
            showToast('已在代码高亮容器中就地直接编辑 (Ctrl+S 保存，Esc 取消)');
            return;
        }
    }

    const editorWrap = document.getElementById('omni-viewport-editor');
    const textarea = document.getElementById('omni-editor-textarea');
    if (editorWrap && textarea) {
        editorWrap.classList.add('active');
        editorWrap.classList.add('split-drawer');
        const btn = document.getElementById('btn-editor-layout-toggle');
        if (btn) btn.textContent = '全屏沉浸';
        window.__ORIGINAL_DOC_CONTENT__ = window.__RAW_DOC_CONTENT__ || '';

        let contentToLoad = window.__RAW_DOC_CONTENT__ || '';
        if (fmt === 'json') {
            try {
                contentToLoad = JSON.stringify(JSON.parse(contentToLoad), null, 2);
            } catch(e) {}
        } else if (fmt === 'xml') {
            if (window.formatXmlString) {
                contentToLoad = window.formatXmlString(contentToLoad);
            }
        }
        textarea.value = contentToLoad;
        updateEditorSubbarTools(fmt);
        updateEditorGutter();
        validateEditorContent(fmt, contentToLoad);

        setTimeout(() => {
            textarea.focus();
            textarea.selectionStart = 0;
            textarea.selectionEnd = 0;
            updateEditorPosInfo();
        }, 50);

        showToast('已进入分栏就地编辑 (上方实时联动预览，Ctrl+S 保存，Esc 取消)');
    }
};

window.saveAndExitEditMode = function() {
    if (!window.__isEditing) return;

    const fmt = window.__DOC_FORMAT__;

    if (fmt === 'csv') {
        const serialized = window.serializeCsvRows();
        window.__RAW_DOC_CONTENT__ = serialized;
        postAct('UPDATE_BUFFER:' + serialized);

        const root = document.getElementById('csv-root');
        if (root) root.classList.remove('editing-mode');
        document.body.classList.remove('is-editing-mode');
        window.__isEditing = false;
        renderCsvGrid();
        showToast('已保存表格并同步至源文件');
        return;
    }

    if (fmt === 'html') {
        const iframe = document.getElementById('html-preview-frame');
        if (iframe && iframe.contentDocument) {
            try {
                const style = iframe.contentDocument.getElementById('__omni_edit_style');
                if (style) style.remove();
            } catch(e) {}
            try { iframe.contentDocument.designMode = 'off'; } catch(e) {}
            const newContent = '<!DOCTYPE html>\n' + (iframe.contentDocument.documentElement ? iframe.contentDocument.documentElement.outerHTML : '');
            window.__RAW_HTML__ = newContent;
            window.__RAW_DOC_CONTENT__ = newContent;
            postAct('UPDATE_BUFFER:' + newContent);
            document.body.classList.remove('is-editing-mode');
            window.__isEditing = false;
            showToast('已保存 HTML 并同步至源文件');
            return;
        }
    }

    if (fmt === 'svg') {
        const canvas = document.getElementById('svg-canvas');
        if (canvas) {
            canvas.classList.remove('svg-editing-active');
            if (window.closeSvgShapeInspector) window.closeSvgShapeInspector();
            const newContent = canvas.innerHTML.trim();
            window.__RAW_SVG__ = newContent;
            window.__RAW_DOC_CONTENT__ = newContent;
            postAct('UPDATE_BUFFER:' + newContent);
            document.body.classList.remove('is-editing-mode');
            window.__isEditing = false;
            showToast('已保存 SVG 矢量图并同步至源文件');
            return;
        }
    }

    if (fmt === 'code') {
        const codeEl = document.querySelector('#code-viewer-root code');
        if (codeEl) {
            codeEl.removeAttribute('contenteditable');
            codeEl.classList.remove('code-in-place-active');
            const newContent = codeEl.innerText || codeEl.textContent;
            window.__RAW_CODE__ = newContent;
            window.__RAW_DOC_CONTENT__ = newContent;
            postAct('UPDATE_BUFFER:' + newContent);
            document.body.classList.remove('is-editing-mode');
            window.__isEditing = false;
            if (window.updateCodeContent) {
                window.updateCodeContent(newContent, null, window.__CODE_LANG__);
            }
            showToast('已保存代码并同步至源文件');
            return;
        }
    }

    const textarea = document.getElementById('omni-editor-textarea');
    if (!textarea) return;
    const newContent = textarea.value;

    if (fmt === 'json') {
        try {
            JSON.parse(newContent);
        } catch(err) {
            showToast('JSON 语法错误，无法保存：' + err.message);
            const tag = document.getElementById('editor-validation-tag');
            if (tag) {
                tag.className = 'editor-validation-tag invalid';
                tag.textContent = '⚠ 语法错误: ' + err.message;
            }
            textarea.focus();
            return;
        }
    } else if (fmt === 'yaml') {
        if (window.jsyaml && window.jsyaml.load) {
            try {
                window.jsyaml.load(newContent);
            } catch(err) {
                showToast('YAML 语法错误，无法保存：' + err.message);
                const tag = document.getElementById('editor-validation-tag');
                if (tag) {
                    tag.className = 'editor-validation-tag invalid';
                    tag.textContent = '⚠ 语法错误: ' + err.message;
                }
                textarea.focus();
                return;
            }
        }
    } else if (fmt === 'xml') {
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(newContent, 'text/xml');
            const errs = doc.getElementsByTagName('parsererror');
            if (errs.length > 0) {
                showToast('XML 语法错误，无法保存：' + (errs[0].textContent.split('\n')[0] || '格式不正确'));
                const tag = document.getElementById('editor-validation-tag');
                if (tag) {
                    tag.className = 'editor-validation-tag invalid';
                    tag.textContent = '⚠ XML 语法错误: ' + (errs[0].textContent.split('\n')[0] || '格式不正确');
                }
                textarea.focus();
                return;
            }
        } catch(err) {
            showToast('XML 语法错误：' + err.message);
            return;
        }
    }

    window.__RAW_DOC_CONTENT__ = newContent;
    postAct('UPDATE_BUFFER:' + newContent);

    const editorWrap = document.getElementById('omni-viewport-editor');
    if (editorWrap) {
        editorWrap.classList.remove('active');
        editorWrap.classList.remove('split-drawer');
    }
    document.body.classList.remove('is-editing-mode');
    window.__isEditing = false;

    if (fmt === 'markdown') {
        showToast('已保存 Markdown 并同步至源文件');
    } else if (fmt === 'json') {
        window.__RAW_JSON__ = newContent;
        initJsonView();
        showToast('已保存 JSON 并同步至源文件');
    } else if (fmt === 'yaml') {
        window.__RAW_YAML__ = newContent;
        initYamlView();
        showToast('已保存 YAML 并同步至源文件');
    } else if (fmt === 'xml') {
        window.__RAW_XML__ = newContent;
        initXmlView();
        showToast('已保存 XML 并刷新树视图');
    } else if (fmt === 'svg') {
        window.__RAW_SVG__ = newContent;
        const c = document.getElementById('svg-canvas');
        if (c) c.innerHTML = newContent;
        initSvgView();
        showToast('已保存 SVG 并重新渲染');
    } else if (fmt === 'mermaid') {
        window.__RAW_MERMAID__ = newContent;
        const root = document.getElementById('mermaid-root');
        if (root) {
            root.removeAttribute('data-processed');
            root.textContent = newContent;
            initMermaidView(false);
        }
        showToast('已保存并重新渲染图表');
    } else if (fmt === 'html') {
        window.__RAW_HTML__ = newContent;
        const iframe = document.getElementById('html-preview-frame');
        if (iframe) iframe.srcdoc = newContent;
        showToast('已保存 HTML 并刷新预览');
    } else if (fmt === 'code') {
        window.__RAW_CODE__ = newContent;
        if (window.updateCodeContent) {
            window.updateCodeContent(newContent, null, window.__CODE_LANG__);
        }
        showToast('已保存代码并同步至源文件');
    } else {
        showToast('已保存并同步至源文件');
    }
};

window.cancelEditMode = function() {
    if (!window.__isEditing) return;

    const fmt = window.__DOC_FORMAT__;
    if (fmt === 'csv') {
        if (window.__CSV_ROWS_BACKUP__) {
            window.__CSV_ROWS__ = window.__CSV_ROWS_BACKUP__;
        }
        const root = document.getElementById('csv-root');
        if (root) root.classList.remove('editing-mode');
        document.body.classList.remove('is-editing-mode');
        window.__isEditing = false;
        renderCsvGrid();
        showToast('已取消编辑并还原数据');
        return;
    }

    if (fmt === 'html') {
        const iframe = document.getElementById('html-preview-frame');
        if (iframe && iframe.contentDocument) {
            try {
                const style = iframe.contentDocument.getElementById('__omni_edit_style');
                if (style) style.remove();
            } catch(e) {}
            try { iframe.contentDocument.designMode = 'off'; } catch(e) {}
            if (window.__HTML_BACKUP__) {
                iframe.srcdoc = window.__HTML_BACKUP__;
                window.__RAW_HTML__ = window.__HTML_BACKUP__;
            }
        }
        document.body.classList.remove('is-editing-mode');
        window.__isEditing = false;
        showToast('已取消编辑并还原数据');
        return;
    }

    if (fmt === 'svg') {
        const canvas = document.getElementById('svg-canvas');
        if (canvas && window.__SVG_BACKUP__) {
            canvas.innerHTML = window.__SVG_BACKUP__;
            canvas.classList.remove('svg-editing-active');
            if (window.closeSvgShapeInspector) window.closeSvgShapeInspector();
            initSvgView();
        }
        document.body.classList.remove('is-editing-mode');
        window.__isEditing = false;
        showToast('已取消 SVG 编辑并还原');
        return;
    }

    if (fmt === 'code') {
        const codeEl = document.querySelector('#code-viewer-root code');
        if (codeEl) {
            codeEl.removeAttribute('contenteditable');
            codeEl.classList.remove('code-in-place-active');
            if (window.__CODE_BACKUP__ !== undefined && window.updateCodeContent) {
                window.updateCodeContent(window.__CODE_BACKUP__, null, window.__CODE_LANG__);
            }
        }
        document.body.classList.remove('is-editing-mode');
        window.__isEditing = false;
        showToast('已取消代码编辑并还原');
        return;
    }

    const editorWrap = document.getElementById('omni-viewport-editor');
    if (editorWrap) {
        editorWrap.classList.remove('active');
        editorWrap.classList.remove('split-drawer');
    }
    document.body.classList.remove('is-editing-mode');
    window.__isEditing = false;

    const badgeText = document.getElementById('badge-text');
    if (badgeText) badgeText.textContent = fmt.toUpperCase() + ' | 已恢复';
    showToast('已取消编辑并返回预览');
};

window.toggleEditorDrawer = function(forceState) {
    if (forceState === false) {
        if (window.__isEditing) window.cancelEditMode();
    } else {
        if (window.__isEditing) window.saveAndExitEditMode();
        else window.enterEditMode();
    }
};

window.omniTriggerChange = function(newText, immediate) {
    window.__RAW_DOC_CONTENT__ = newText;
    postAct('UPDATE_BUFFER:' + (newText || ''));
    showToast('已同步至 Notepad++ (Ctrl+Z 撤销)');
};

window.omniFlushSync = function() {
    if (window.__isEditing) {
        window.saveAndExitEditMode();
    }
};

function updateEditorSubbarTools(fmt) {
    const tools = document.getElementById('editor-subbar-tools');
    if (!tools) return;
    let html = '';
    if (fmt === 'markdown') {
        html = `<span class='editor-tool-badge'>Markdown 文档</span>
            <button class='btn-pill' onclick='insertMdSnippet("bold")' title='粗体 (Ctrl+B)'><b>B</b></button>
            <button class='btn-pill' onclick='insertMdSnippet("italic")' title='斜体 (Ctrl+I)'><i>I</i></button>
            <button class='btn-pill' onclick='insertMdSnippet("h2")' title='二级标题'>H2</button>
            <button class='btn-pill' onclick='insertMdSnippet("code")' title='代码块'>&lt;/&gt;</button>
            <button class='btn-pill' onclick='insertMdSnippet("table")' title='插入表格模板'>表格</button>
            <button class='btn-pill' onclick='insertMdSnippet("quote")' title='引用'>引用</button>`;
    } else if (fmt === 'json') {
        html = `<span class='editor-tool-badge'>JSON 源码</span>
            <button class='btn-pill' onclick='formatEditorJson()' title='按 2 空格美化缩进 (Ctrl+Alt+F)'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.sparkles) || ""}<span>美化</span></button>
            <button class='btn-pill' onclick='minifyEditorJson()' title='压缩为单行'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.compress) || ""}<span>压缩</span></button>`;
    } else if (fmt === 'yaml') {
        html = `<span class='editor-tool-badge'>YAML 源码</span>
            <button class='btn-pill' onclick='beautifyEditorYaml()' title='美化 YAML 缩进 (Ctrl+Alt+F)'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.sparkles) || ""}<span>美化</span></button>`;
    } else if (fmt === 'svg') {
        html = `<span class='editor-tool-badge'>SVG 源码</span>
            <button class='btn-pill' onclick='formatEditorSvg()' title='规范化格式化 XML (Ctrl+Alt+F)'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.sparkles) || ""}<span>美化 XML</span></button>`;
    } else if (fmt === 'mermaid') {
        html = `<span class='editor-tool-badge'>Mermaid 源码</span>
            <button class='btn-pill' onclick='insertMermaidSnippet("flow")' title='流程图模板'>流程图</button>
            <button class='btn-pill' onclick='insertMermaidSnippet("seq")' title='时序图模板'>时序图</button>
            <button class='btn-pill' onclick='insertMermaidSnippet("class")' title='类图模板'>类图</button>`;
    } else if (fmt === 'html') {
        html = `<span class='editor-tool-badge'>HTML 源码</span>
            <button class='btn-pill' onclick='formatEditorHtml()' title='格式化 HTML 标签 (Ctrl+Alt+F)'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.sparkles) || ""}<span>美化</span></button>`;
    } else if (fmt === 'xml') {
        html = `<span class='editor-tool-badge'>XML 源码</span>
            <button class='btn-pill' onclick='formatEditorXml()' title='按 2 空格美化 XML 缩进 (Ctrl+Alt+F)'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.sparkles) || ""}<span>美化</span></button>
            <button class='btn-pill' onclick='copyEntireXml()' title='复制代码内容'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.copy) || ""}<span>复制</span></button>`;
    } else if (fmt === 'code') {
        const langLabel = (window.__CODE_LANG__ || 'code').toUpperCase();
        html = `<span class='editor-tool-badge'>` + langLabel + ` 源码</span>
            <button class='btn-pill' onclick='copyEntireCode()' title='复制代码内容'>${(window.__OMNI_ICONS__ && window.__OMNI_ICONS__.copy) || ""}<span>复制代码</span></button>`;
    } else {
        html = `<span class='editor-tool-badge'>文档源码</span>`;
    }
    tools.innerHTML = html;
}

window.formatEditorXml = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (ta && window.formatXmlString) {
        ta.value = window.formatXmlString(ta.value);
        updateEditorGutter();
        validateEditorContent('xml', ta.value);
        showToast('已美化 XML 缩进');
    }
};

window.copyEntireXml = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (ta) {
        copyTextToClipboard(ta.value);
        showToast('已复制 XML 源码');
    }
};

function updateEditorGutter() {
    const textarea = document.getElementById('omni-editor-textarea');
    const gutter = document.getElementById('editor-gutter');
    const charCount = document.getElementById('editor-char-count');
    if (!textarea || !gutter) return;

    const text = textarea.value;
    const lines = text.split('\n').length;
    let gutterText = '';
    for (let i = 1; i <= lines; i++) {
        gutterText += i + '\n';
    }
    gutter.textContent = gutterText;
    if (charCount) charCount.textContent = `${lines} 行, ${text.length} 字符`;
}

function updateEditorPosInfo() {
    const textarea = document.getElementById('omni-editor-textarea');
    const pos = document.getElementById('editor-pos-info');
    if (!textarea || !pos) return;
    const start = textarea.selectionStart;
    const lines = textarea.value.substring(0, start).split('\n');
    const lineNum = lines.length;
    const colNum = lines[lines.length - 1].length + 1;
    pos.textContent = `第 ${lineNum} 行, 第 ${colNum} 列`;
}

window.syncEditorGutterScroll = function() {
    const textarea = document.getElementById('omni-editor-textarea');
    const gutter = document.getElementById('editor-gutter');
    if (textarea && gutter) {
        gutter.scrollTop = textarea.scrollTop;
    }
};

let livePreviewDebounce = null;
window.onEditorTextareaInput = function(val) {
    updateEditorGutter();
    updateEditorPosInfo();
    const fmt = window.__DOC_FORMAT__;
    validateEditorContent(fmt, val);

    const editorWrap = document.getElementById('omni-viewport-editor');
    if (editorWrap && editorWrap.classList.contains('split-drawer')) {
        clearTimeout(livePreviewDebounce);
        livePreviewDebounce = setTimeout(() => {
            if (fmt === 'mermaid') {
                const root = document.getElementById('mermaid-root');
                if (root) {
                    root.removeAttribute('data-processed');
                    root.textContent = val;
                    initMermaidView(false);
                }
            } else if (fmt === 'yaml') {
                window.__RAW_YAML__ = val;
                initYamlView();
            } else if (fmt === 'json') {
                try {
                    JSON.parse(val);
                    window.__RAW_JSON__ = val;
                    initJsonView();
                } catch(e) {}
            } else if (fmt === 'xml') {
                try {
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(val, 'text/xml');
                    if (doc.getElementsByTagName('parsererror').length === 0) {
                        window.__RAW_XML__ = val;
                        initXmlView();
                    }
                } catch(e) {}
            }
        }, 200);
    }
};

function validateEditorContent(fmt, val) {
    const tag = document.getElementById('editor-validation-tag');
    if (!tag) return;
    if (fmt === 'json') {
        try {
            JSON.parse(val);
            tag.className = 'editor-validation-tag valid';
            tag.textContent = '✓ JSON 语法有效';
        } catch(e) {
            tag.className = 'editor-validation-tag invalid';
            tag.textContent = '⚠ 语法错误: ' + e.message;
        }
    } else if (fmt === 'yaml') {
        if (window.jsyaml && window.jsyaml.load) {
            try {
                window.jsyaml.load(val);
                tag.className = 'editor-validation-tag valid';
                tag.textContent = '✓ YAML 语法有效';
            } catch(e) {
                tag.className = 'editor-validation-tag invalid';
                tag.textContent = '⚠ 语法错误: ' + e.message;
            }
        } else {
            tag.className = 'editor-validation-tag valid';
            tag.textContent = 'YAML 文本模式';
        }
    } else if (fmt === 'xml') {
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(val, 'text/xml');
            const errs = doc.getElementsByTagName('parsererror');
            if (errs.length > 0) {
                tag.className = 'editor-validation-tag invalid';
                tag.textContent = '⚠ XML 语法错误: ' + (errs[0].textContent.split('\n')[0] || '格式不正确');
            } else {
                tag.className = 'editor-validation-tag valid';
                tag.textContent = '✓ XML 语法有效';
            }
        } catch(e) {
            tag.className = 'editor-validation-tag invalid';
            tag.textContent = '⚠ XML 错误: ' + e.message;
        }
    } else if (fmt === 'svg') {
        if (val.includes('<svg') && val.includes('</svg>')) {
            tag.className = 'editor-validation-tag valid';
            tag.textContent = '✓ SVG 标签闭合';
        } else {
            tag.className = 'editor-validation-tag invalid';
            tag.textContent = '⚠ 缺少 <svg> 根标签';
        }
    } else if (fmt === 'code') {
        tag.className = 'editor-validation-tag valid';
        tag.textContent = '✓ 代码就绪';
    } else {
        tag.className = 'editor-validation-tag valid';
        tag.textContent = '就地编辑中';
    }
}

window.handleEditorKeydown = function(e) {
    const ta = e.target;
    if (e.key === 'Tab') {
        e.preventDefault();
        const start = ta.selectionStart;
        const end = ta.selectionEnd;
        if (e.shiftKey) {
            const val = ta.value;
            const lineStart = val.lastIndexOf('\n', start - 1) + 1;
            if (val.substring(lineStart, lineStart + 2) === '  ') {
                ta.value = val.substring(0, lineStart) + val.substring(lineStart + 2);
                ta.selectionStart = Math.max(lineStart, start - 2);
                ta.selectionEnd = Math.max(lineStart, end - 2);
            }
        } else {
            ta.value = ta.value.substring(0, start) + '  ' + ta.value.substring(end);
            ta.selectionStart = ta.selectionEnd = start + 2;
        }
        window.onEditorTextareaInput(ta.value);
        return;
    }
    if (e.key === 'Enter') {
        const val = ta.value;
        const start = ta.selectionStart;
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const currentLine = val.substring(lineStart, start);
        const match = currentLine.match(/^(\s+)/);
        if (match) {
            e.preventDefault();
            const indent = match[1];
            ta.value = val.substring(0, start) + '\n' + indent + val.substring(start);
            ta.selectionStart = ta.selectionEnd = start + 1 + indent.length;
            window.onEditorTextareaInput(ta.value);
            return;
        }
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        window.saveAndExitEditMode();
        return;
    }
    if (e.key === 'Escape') {
        e.preventDefault();
        window.cancelEditMode();
        return;
    }
    setTimeout(updateEditorPosInfo, 10);
};

window.formatEditorJson = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;

    try {
        const obj = JSON.parse(ta.value);
        ta.value = JSON.stringify(obj, null, 2);
        updateEditorGutter();
        validateEditorContent('json', ta.value);
        showToast('已格式化 JSON');
    } catch(err) {
        showToast('JSON 语法错误，无法格式化: ' + err.message);
    }
};

window.minifyEditorJson = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;
    try {
        const obj = JSON.parse(ta.value);
        ta.value = JSON.stringify(obj);
        updateEditorGutter();
        validateEditorContent('json', ta.value);
        showToast('已压缩 JSON');
    } catch(err) {
        showToast('JSON 语法错误，无法压缩: ' + err.message);
    }
};

window.beautifyEditorYaml = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;
    try {
        if (window.jsyaml && window.jsyaml.load && window.jsyaml.dump) {
            const parsed = window.jsyaml.load(ta.value);
            ta.value = window.jsyaml.dump(parsed, { indent: 2, lineWidth: -1 });
            updateEditorGutter();
            validateEditorContent('yaml', ta.value);
            showToast('已美化 YAML 缩进');
        } else {
            showToast('YAML 解析引擎初始化中，请稍候');
        }
    } catch(err) {
        showToast('YAML 语法错误，美化失败: ' + err.message);
    }
};

window.formatEditorSvg = function() {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;
    let xml = ta.value.trim();
    let formatted = '';
    let pad = 0;
    const reg = /(>)(<)(\/*)/g;
    xml = xml.replace(reg, '$1\r\n$2$3');
    const lines = xml.split('\r\n');
    for (let i = 0; i < lines.length; i++) {
        let node = lines[i].trim();
        if (!node) continue;
        let indent = 0;
        if (node.match(/.+<\/\w[^>]*>$/)) {
            indent = 0;
        } else if (node.match(/^<\/\w/) && pad > 0) {
            pad--;
        } else if (node.match(/^<\w[^>]*[^\/]>.*$/)) {
            indent = 1;
        } else {
            indent = 0;
        }
        let padding = '';
        for (let j = 0; j < pad; j++) padding += '  ';
        formatted += padding + node + '\r\n';
        pad += indent;
    }
    ta.value = formatted.trim();
    updateEditorGutter();
    validateEditorContent('svg', ta.value);
    showToast('已格式化 XML');
};

window.formatEditorHtml = function() {
    window.formatEditorSvg();
};

window.insertMdSnippet = function(type) {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const sel = ta.value.substring(start, end);
    let before = '', after = '', insert = '';
    if (type === 'bold') { before = '**'; after = '**'; insert = sel || '粗体文字'; }
    else if (type === 'italic') { before = '*'; after = '*'; insert = sel || '斜体文字'; }
    else if (type === 'h2') { before = '\n## '; after = '\n'; insert = sel || '标题'; }
    else if (type === 'code') { before = '\n```\n'; after = '\n```\n'; insert = sel || 'code here'; }
    else if (type === 'table') { insert = '\n| 列 1 | 列 2 | 列 3 |\n| --- | --- | --- |\n| 内容 A | 内容 B | 内容 C |\n'; }
    else if (type === 'quote') { before = '\n> '; after = '\n'; insert = sel || '引用内容'; }
    ta.value = ta.value.substring(0, start) + before + insert + after + ta.value.substring(end);
    ta.focus();
    ta.selectionStart = start + before.length;
    ta.selectionEnd = start + before.length + insert.length;
    updateEditorGutter();
};

window.insertMermaidSnippet = function(type) {
    const ta = document.getElementById('omni-editor-textarea');
    if (!ta) return;
    let snippet = '';
    if (type === 'flow') {
        snippet = '\nflowchart TD\n    A[开始] --> B{判断}\n    B -- 是 --> C[处理]\n    B -- 否 --> D[结束]\n    C --> D\n';
    } else if (type === 'seq') {
        snippet = '\nsequenceDiagram\n    autonumber\n    actor 用户\n    participant 系统\n    用户->>系统: 发送请求\n    系统-->>用户: 返回数据\n';
    } else if (type === 'class') {
        snippet = '\nclassDiagram\n    class Animal {\n        +String name\n        +move()\n    }\n';
    }
    const start = ta.selectionStart;
    ta.value = ta.value.substring(0, start) + snippet + ta.value.substring(ta.selectionEnd);
    ta.focus();
    ta.selectionStart = ta.selectionEnd = start + snippet.length;
    updateEditorGutter();
};

// ==================== IN-PLACE PREVIEW EDITING CONTROLLERS ====================
window.closeAllActiveInPlaceEditors = function(save = true, exceptEl = null) {
    // 1. 关闭所有正在就地编辑的 Markdown 块
    const editingMdBlocks = document.querySelectorAll('.md-block-editing');
    editingMdBlocks.forEach(b => {
        if (b === exceptEl || (exceptEl && b.contains(exceptEl))) return;
        if (typeof b.__FINISH_EDIT__ === 'function') {
            b.__FINISH_EDIT__(save);
        } else {
            b.classList.remove('md-block-editing');
            if (b.__ORIGINAL_HTML__) b.innerHTML = b.__ORIGINAL_HTML__;
        }
    });

    // 2. 关闭所有活跃的 Mermaid 节点输入框
    const mmEditors = document.querySelectorAll('.mermaid-node-editor');
    mmEditors.forEach(ed => {
        if (ed === exceptEl) return;
        if (save && typeof ed.__COMMIT__ === 'function') {
            ed.__COMMIT__();
        } else {
            ed.remove();
        }
    });

    // 3. 关闭所有活跃的 SVG 文本输入框
    const svgEditors = document.querySelectorAll('.svg-inline-text-editor');
    svgEditors.forEach(ed => {
        if (ed === exceptEl) return;
        if (save && typeof ed.__COMMIT__ === 'function') {
            ed.__COMMIT__();
        } else {
            ed.remove();
        }
    });

    // 4. 关闭所有活跃的 JSON/YAML 行内输入框
    const jsonInputs = document.querySelectorAll('.json-inline-input');
    jsonInputs.forEach(inp => {
        if (inp === exceptEl) return;
        if (save && typeof inp.__COMMIT__ === 'function') {
            inp.__COMMIT__();
        } else if (typeof inp.__CANCEL__ === 'function') {
            inp.__CANCEL__();
        } else {
            inp.blur();
        }
    });

    // 5. 关闭所有活跃的 XML 行内输入框
    const xmlInputs = document.querySelectorAll('.xml-inline-input, .xml-inline-textarea');
    xmlInputs.forEach(inp => {
        if (inp === exceptEl) return;
        if (save && typeof inp.__COMMIT__ === 'function') {
            inp.__COMMIT__();
        } else if (typeof inp.__CANCEL__ === 'function') {
            inp.__CANCEL__();
        } else {
            inp.blur();
        }
    });

    // 6. 关闭所有活跃的 CSV 单元格编辑
    const csvCells = document.querySelectorAll('.csv-cell-in-editing');
    csvCells.forEach(cell => {
        if (cell === exceptEl) return;
        if (typeof cell.__FINISH__ === 'function') {
            cell.__FINISH__(save);
        } else {
            cell.blur();
        }
    });
};

// 全局空白处点击时自动保存并关闭未提交的就地编辑输入框 (含打开抑制保护与脱离 DOM 节点安全防护)
window.__suppressOutsideClickUntil = 0;
document.addEventListener('click', function(e) {
    if (Date.now() < window.__suppressOutsideClickUntil) return;
    if (!e.target || !document.body.contains(e.target)) return;
    if (e.target.closest('.md-block-editor-wrap, .mermaid-node-editor, .svg-inline-text-editor, .json-inline-input, .xml-inline-input, .csv-cell-in-editing, .dropdown, .palette-popover, .btn, .btn-pill, button, input, textarea, a, select')) {
        return;
    }
    window.closeAllActiveInPlaceEditors(true);
});

window.initMarkdownInPlaceEditing = function() {
    const container = document.getElementById('md-container');
    if (!container) return;
    if (container.hasAttribute('data-inplace-bound')) return;
    container.setAttribute('data-inplace-bound', 'true');

    container.addEventListener('dblclick', function(e) {
        window.__suppressOutsideClickUntil = Date.now() + 400;
        if (e.target.closest('.code-block-header, button, a, input, textarea')) return;

        // 优先升级到完整容器块（代码块整体、GitHub Alert 卡片、引用块、表格），避免残留多余预览外壳
        let block = e.target.closest('.code-block-wrapper')
            || e.target.closest('.markdown-alert')
            || e.target.closest('blockquote')
            || e.target.closest('table')
            || e.target.closest('p, h1, h2, h3, h4, h5, h6, li, pre');
        if (!block || !container.contains(block) || block.classList.contains('md-block-editing') || block.querySelector('.md-block-textarea')) return;

        e.stopPropagation();
        startEditMarkdownBlock(block);
    });
};

function startEditMarkdownBlock(block) {
    window.__suppressOutsideClickUntil = Date.now() + 400;
    // 在开启当前块编辑前，自动关闭并保存其他已在编辑状态的输入框
    window.closeAllActiveInPlaceEditors(true, block);

    block.__ORIGINAL_HTML__ = block.innerHTML;
    block.classList.add('md-block-editing');

    const container = document.getElementById('md-container');
    let lineIdx = -1;
    let targetEl = block;
    while (targetEl && targetEl !== document.body && targetEl !== container) {
        let id = targetEl.id || '';
        let m = id.match(/^pragma-line-(\d+)$/);
        if (m) { lineIdx = parseInt(m[1], 10); break; }
        let a = targetEl.querySelector && targetEl.querySelector('[id^="pragma-line-"]');
        if (a) {
            let am = a.id.match(/^pragma-line-(\d+)$/);
            if (am) { lineIdx = parseInt(am[1], 10); break; }
        }
        targetEl = targetEl.parentElement;
    }

    let startLine = lineIdx;
    let endLine = lineIdx;
    let initialText = '';

    const usesCrLf = window.__RAW_DOC_CONTENT__ && window.__RAW_DOC_CONTENT__.indexOf('\r\n') >= 0;
    if (startLine >= 0 && window.__RAW_DOC_CONTENT__) {
        const lines = window.__RAW_DOC_CONTENT__.replace(/\r\n/g, '\n').split('\n');

        // 查找紧跟在当前 block 之后的下一个 pragma 锚点行号（排除当前 block 内部的元素）
        let nextStartLine = lines.length;
        if (container) {
            const allPragmas = container.querySelectorAll('[id^="pragma-line-"]');
            for (let i = 0; i < allPragmas.length; i++) {
                const el = allPragmas[i];
                if (block.contains(el)) continue;
                const pm = el.id.match(/^pragma-line-(\d+)$/);
                if (pm) {
                    const l = parseInt(pm[1], 10);
                    if (l > startLine && l < nextStartLine) {
                        nextStartLine = l;
                    }
                }
            }
        }

        // 确定 endLine：剔除区间末尾可能存在的空行，但不得低于 startLine
        endLine = nextStartLine - 1;
        while (endLine > startLine && (lines[endLine] === undefined || !lines[endLine].trim())) {
            endLine--;
        }

        initialText = lines.slice(startLine, endLine + 1).join('\n');
    } else {
        let tag = block.tagName.toLowerCase();
        let prefix = '';
        if (tag === 'h1') prefix = '# ';
        else if (tag === 'h2') prefix = '## ';
        else if (tag === 'h3') prefix = '### ';
        else if (tag === 'h4') prefix = '#### ';
        else if (tag === 'h5') prefix = '##### ';
        else if (tag === 'h6') prefix = '###### ';
        else if (tag === 'blockquote') prefix = '> ';
        else if (tag === 'li') prefix = '- ';
        initialText = prefix + (block.innerText || '').trim();
    }

    block.innerHTML = `
        <div class='md-block-editor-wrap'>
            <textarea class='md-block-textarea' spellcheck='false'></textarea>
            <div class='md-block-editor-bar'>
                <span class='md-block-tip'>Ctrl+Enter 保存并编译 · Esc 取消</span>
                <div class='md-block-actions'>
                    ${startLine >= 0 ? `<button class='btn-pill btn-mini' type='button' id='btn-md-block-goto' title='在 Notepad++ 中定位并直接编辑此段落源码'>跳转源码</button>` : ''}
                    <button class='btn-pill btn-mini primary' type='button' id='btn-md-block-save'>保存</button>
                    <button class='btn-pill btn-mini' type='button' id='btn-md-block-cancel'>取消</button>
                </div>
            </div>
        </div>
    `;

    const ta = block.querySelector('.md-block-textarea');
    ta.value = initialText;

    // 根据行数计算初始高度，支持多行完整呈现（解决多行只露单行的问题）
    const lineCount = (initialText.match(/\n/g) || []).length + 1;
    const initHeight = Math.max(lineCount * 22 + 20, 56);
    ta.style.height = initHeight + 'px';

    setTimeout(() => {
        ta.focus();
        ta.selectionStart = ta.selectionEnd = ta.value.length;
        ta.style.height = Math.max(ta.scrollHeight, initHeight) + 'px';
    }, 20);

    ta.addEventListener('input', () => {
        ta.style.height = 'auto';
        ta.style.height = Math.max(ta.scrollHeight, 46) + 'px';
    });

    let finished = false;
    function commit() {
        if (finished) return;
        finished = true;
        delete block.__FINISH_EDIT__;
        const newText = ta.value;
        block.classList.remove('md-block-editing');
        if (newText === initialText) {
            block.innerHTML = block.__ORIGINAL_HTML__;
            return;
        }
        if (startLine >= 0 && window.__RAW_DOC_CONTENT__) {
            const lines = window.__RAW_DOC_CONTENT__.replace(/\r\n/g, '\n').split('\n');
            const newLines = newText.replace(/\r\n/g, '\n').split('\n');
            lines.splice(startLine, endLine - startLine + 1, ...newLines);
            const fullText = lines.join(usesCrLf ? '\r\n' : '\n');
            window.__RAW_DOC_CONTENT__ = fullText;
            window.omniTriggerChange(fullText, false);
        } else if (window.__RAW_DOC_CONTENT__) {
            const oldTrimmed = block.innerText ? block.innerText.trim() : '';
            if (oldTrimmed) {
                const updated = window.__RAW_DOC_CONTENT__.replace(oldTrimmed, newText);
                window.__RAW_DOC_CONTENT__ = updated;
                window.omniTriggerChange(updated, false);
            }
        }
        showToast('已更新段落并同步至源文件');
    }

    function cancel() {
        if (finished) return;
        finished = true;
        delete block.__FINISH_EDIT__;
        block.classList.remove('md-block-editing');
        block.innerHTML = block.__ORIGINAL_HTML__;
    }

    block.__FINISH_EDIT__ = function(shouldSave) {
        if (shouldSave) commit();
        else cancel();
    };

    ta.addEventListener('keydown', (evt) => {
        if (evt.ctrlKey && evt.key === 'Enter') { evt.preventDefault(); commit(); }
        else if (evt.key === 'Escape') { evt.preventDefault(); cancel(); }
        else if (evt.key === 'Tab') {
            evt.preventDefault();
            const s = ta.selectionStart, ePos = ta.selectionEnd;
            ta.value = ta.value.substring(0, s) + '  ' + ta.value.substring(ePos);
            ta.selectionStart = ta.selectionEnd = s + 2;
        }
    });

    const btnSave = block.querySelector('#btn-md-block-save');
    const btnCancel = block.querySelector('#btn-md-block-cancel');
    const btnGoto = block.querySelector('#btn-md-block-goto');
    if (btnSave) btnSave.onclick = commit;
    if (btnCancel) btnCancel.onclick = cancel;
    if (btnGoto) {
        btnGoto.onclick = () => {
            cancel();
            postAct('JUMP_TO_LINE:' + startLine);
        };
    }
}

let activeSvgShape = null;
window.initSvgInPlaceEditing = function() {
    const canvas = document.getElementById('svg-canvas');
    if (!canvas) return;
    if (canvas.hasAttribute('data-inplace-bound')) return;
    canvas.setAttribute('data-inplace-bound', 'true');

    canvas.addEventListener('dblclick', function(e) {
        const textNode = e.target.closest('text, tspan');
        if (!textNode) return;
        e.preventDefault();
        e.stopPropagation();
        window.__suppressOutsideClickUntil = Date.now() + 400;

        // 立即解除平移锁定，杜绝画布跟随鼠标晃动
        svgPanning = false;
        const canvasEl = document.getElementById('svg-canvas');
        if (canvasEl) canvasEl.classList.remove('is-panning');
        const vp = document.getElementById('svg-viewport');
        if (vp) vp.style.cursor = 'grab';

        // 立即关闭所有活跃的就地编辑输入框
        window.closeAllActiveInPlaceEditors(true);

        const rect = textNode.getBoundingClientRect();
        const currentText = textNode.textContent.trim();
        if (!currentText) return;
        const isMultiline = currentText.indexOf('\n') >= 0 || currentText.length > 48;
        const desiredWidth = Math.min(
            Math.max(Math.round(rect.width) + 56, currentText.length * 11 + 40, 220),
            Math.max(220, window.innerWidth - 24)
        );

        const wrap = document.createElement('div');
        wrap.className = 'svg-inline-editor-wrap';
        wrap.style.width = desiredWidth + 'px';

        const input = document.createElement(isMultiline ? 'textarea' : 'input');
        input.className = 'svg-inline-text-editor';
        if (isMultiline) input.rows = Math.min(6, Math.max(2, currentText.split('\n').length));
        input.value = currentText;

        const bar = document.createElement('div');
        bar.className = 'svg-inline-editor-bar';
        bar.innerHTML = `<span class='svg-inline-hint'>${isMultiline ? 'Ctrl+Enter' : 'Enter'} 保存 · Esc 取消</span><div class='svg-inline-btns'><button type='button' class='btn-pill btn-mini primary' data-act='save'>保存</button><button type='button' class='btn-pill btn-mini' data-act='cancel'>取消</button></div>`;

        wrap.appendChild(input);
        wrap.appendChild(bar);
        document.body.appendChild(wrap);

        const wrapH = wrap.offsetHeight || 72;
        const leftPos = Math.min(Math.max(12, Math.round(rect.left - 8)), Math.max(12, window.innerWidth - desiredWidth - 12));
        const preferTop = Math.round(rect.top - 8);
        const topPos = Math.min(Math.max(48, preferTop), Math.max(48, window.innerHeight - wrapH - 12));
        wrap.style.left = leftPos + 'px';
        wrap.style.top = topPos + 'px';

        wrap.__COMMIT__ = commit;
        let committed = false;
        function cleanup() {
            input.removeEventListener('blur', onBlur);
            wrap.remove();
        }
        function cancel() {
            if (committed) return;
            committed = true;
            cleanup();
        }
        function commit() {
            if (committed) return;
            committed = true;
            const newText = input.value.trim();
            cleanup();

            if (!newText || newText === currentText) return;

            textNode.textContent = newText;

            const oldRaw = window.__RAW_DOC_CONTENT__ || window.__RAW_SVG__ || '';
            if (!oldRaw) return;

            const xmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            const escCurrent = xmlEsc(currentText);
            const escNew = xmlEsc(newText);

            let newRaw = oldRaw;
            if (oldRaw.includes(escCurrent)) {
                newRaw = oldRaw.replace(escCurrent, escNew);
            } else if (oldRaw.includes(currentText)) {
                newRaw = oldRaw.replace(currentText, escNew);
            } else {
                const reEsc = currentText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                newRaw = oldRaw.replace(new RegExp(reEsc), escNew);
            }

            window.__RAW_SVG__ = newRaw;
            window.__RAW_DOC_CONTENT__ = newRaw;
            window.omniTriggerChange(newRaw, false);
            showToast('已修改 SVG 文本并同步至 Notepad++');
        }
        function onBlur(evt) {
            if (evt && evt.relatedTarget && wrap.contains(evt.relatedTarget)) return;
            setTimeout(() => {
                if (!committed && !wrap.contains(document.activeElement)) commit();
            }, 60);
        }

        bar.querySelector('[data-act="save"]').addEventListener('mousedown', (e) => { e.preventDefault(); commit(); });
        bar.querySelector('[data-act="cancel"]').addEventListener('mousedown', (e) => { e.preventDefault(); cancel(); });
        input.addEventListener('keydown', (evt) => {
            if ((isMultiline && evt.key === 'Enter' && (evt.ctrlKey || evt.metaKey)) || (!isMultiline && evt.key === 'Enter')) {
                evt.preventDefault();
                commit();
            } else if (evt.key === 'Escape') {
                evt.preventDefault();
                cancel();
            }
        });
        input.addEventListener('blur', onBlur);

        setTimeout(() => {
            input.focus({ preventScroll: true });
            input.select();
        }, 20);
    });

    canvas.addEventListener('click', function(e) {
        const shape = e.target.closest('path, rect, circle, ellipse, polygon, line, polyline');
        if (!shape || shape.tagName.toLowerCase() === 'svg') return;
        if (!document.body.classList.contains('is-editing-mode')) return;
        e.stopPropagation();
        selectSvgShape(shape);
    });
};

function selectSvgShape(shape) {
    closeSvgShapeInspector();
    activeSvgShape = shape;

    const rect = shape.getBoundingClientRect();
    const comp = window.getComputedStyle(shape);

    const inspector = document.createElement('div');
    inspector.id = 'svg-shape-inspector';
    inspector.className = 'svg-shape-inspector';
    inspector.style.left = Math.min(window.innerWidth - 260, Math.max(10, rect.left)) + 'px';
    inspector.style.top = Math.max(45, rect.top - 40) + 'px';

    let curFill = shape.getAttribute('fill') || comp.fill || '#3b82f6';
    if (curFill === 'none') curFill = '#3b82f6';
    let curStroke = shape.getAttribute('stroke') || comp.stroke || '#1e293b';
    if (curStroke === 'none') curStroke = '#1e293b';
    let curWidth = parseFloat(shape.getAttribute('stroke-width') || comp.strokeWidth || '1');

    inspector.innerHTML = `
        <label>填充 <input type='color' id='svg-insp-fill' value='${curFill}' /></label>
        <label>描边 <input type='color' id='svg-insp-stroke' value='${curStroke}' /></label>
        <label>粗细 <input type='number' id='svg-insp-width' min='0' max='30' step='1' value='${curWidth}' /></label>
        <button class='btn-pill btn-mini' id='btn-svg-insp-close' type='button'>✕</button>
    `;

    inspector.querySelector('#svg-insp-fill').oninput = function() {
        shape.setAttribute('fill', this.value);
    };
    inspector.querySelector('#svg-insp-stroke').oninput = function() {
        shape.setAttribute('stroke', this.value);
    };
    inspector.querySelector('#svg-insp-width').oninput = function() {
        shape.setAttribute('stroke-width', this.value);
    };
    inspector.querySelector('#btn-svg-insp-close').onclick = closeSvgShapeInspector;

    document.body.appendChild(inspector);
}

window.closeSvgShapeInspector = function() {
    const insp = document.getElementById('svg-shape-inspector');
    if (insp) insp.remove();
    activeSvgShape = null;
};

window.initMermaidInPlaceEditing = function() {
    const canvas = document.getElementById('mermaid-canvas');
    if (!canvas) return;
    if (canvas.dataset.inplaceBound === 'true') return;
    canvas.dataset.inplaceBound = 'true';

    canvas.addEventListener('dblclick', function(e) {
        // 中断正在进行的平移拖拽，防止冲突
        mmPanning = false;
        canvas.classList.remove('is-panning');

        // 兼容全部 7 种 Mermaid 图表 (flowchart/sequence/class/er/state/pie/gitGraph) 的可编辑文本与节点
        const textSelector = 'text, tspan, .nodeLabel, .edgeLabel, .messageText, .loopText, .labelText, .noteText, .pieTitleText, .commit-label, .branch-label, .tag-label, .entityLabel, .relationshipLabel, .classTitle, .title-text, .sectionTitle, span, p';
        const nodeSelector = '.node, .cluster, .actor, .label, .edgeLabel, .legend, .statediagram-state, g[id^="flowchart-"], g[id^="entity-"], g.classGroup, g.stateGroup, .title-text, .sectionTitle';
        const directTextEl = e.target.closest(textSelector);
        const target = directTextEl || e.target.closest(nodeSelector);
        if (!target || target.tagName.toLowerCase() === 'svg') return;

        const clickedTextEl = directTextEl || target.querySelector(textSelector) || target;
        const currentText = (clickedTextEl.textContent || '').trim();
        if (!currentText) return;

        e.preventDefault();
        e.stopPropagation();
        window.__suppressOutsideClickUntil = Date.now() + 400;
        window.closeAllActiveInPlaceEditors(true);

        const textRect = clickedTextEl.getBoundingClientRect();
        const targetRect = target.getBoundingClientRect();
        const rect = (textRect.width > 0 && textRect.height > 0) ? textRect : targetRect;
        const isMultiline = currentText.indexOf('\n') >= 0 || currentText.length > 44;
        const desiredWidth = Math.min(
            Math.max(Math.round(rect.width) + 56, currentText.length * 11 + 40, 220),
            Math.max(220, window.innerWidth - 24)
        );

        const wrap = document.createElement('div');
        wrap.className = 'svg-inline-editor-wrap mermaid-node-editor';
        wrap.style.width = desiredWidth + 'px';

        const input = document.createElement(isMultiline ? 'textarea' : 'input');
        input.className = 'svg-inline-text-editor';
        if (isMultiline) input.rows = Math.min(6, Math.max(2, currentText.split('\n').length));
        input.value = currentText;

        const bar = document.createElement('div');
        bar.className = 'svg-inline-editor-bar';
        bar.innerHTML = `<span class='svg-inline-hint'>${isMultiline ? 'Ctrl+Enter' : 'Enter'} 保存 · Esc 取消</span><div class='svg-inline-btns'><button type='button' class='btn-pill btn-mini primary' data-act='save'>保存</button><button type='button' class='btn-pill btn-mini' data-act='cancel'>取消</button></div>`;

        wrap.appendChild(input);
        wrap.appendChild(bar);
        document.body.appendChild(wrap);

        const wrapH = wrap.offsetHeight || 72;
        const leftPos = Math.min(Math.max(12, Math.round(rect.left - 8)), Math.max(12, window.innerWidth - desiredWidth - 12));
        const topPos = Math.min(Math.max(48, Math.round(rect.top - 8)), Math.max(48, window.innerHeight - wrapH - 12));
        wrap.style.left = leftPos + 'px';
        wrap.style.top = topPos + 'px';

        wrap.__COMMIT__ = commit;
        let committed = false;
        function cleanup() {
            input.removeEventListener('blur', onBlur);
            wrap.remove();
        }
        function cancel() {
            if (committed) return;
            committed = true;
            cleanup();
        }
        function commit() {
            if (committed) return;
            committed = true;
            const newText = input.value.trim();
            cleanup();
            if (!newText || newText === currentText) return;
            const oldContent = window.__RAW_MERMAID__ || window.__RAW_DOC_CONTENT__ || '';
            if (!oldContent) return;

            let newContent = oldContent;
            if (oldContent.includes(currentText)) {
                // 单处精准替换，避免全局替换误伤同名节点 ID 或关键字
                newContent = oldContent.replace(currentText, newText);
            } else {
                const esc = currentText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                newContent = oldContent.replace(new RegExp(esc), newText);
            }
            if (newContent === oldContent) {
                showToast('未在源码中找到匹配文本，请双击源码编辑');
                return;
            }
            window.__RAW_MERMAID__ = newContent;
            window.__RAW_DOC_CONTENT__ = newContent;
            window.omniTriggerChange(newContent, true);
            const root = document.getElementById('mermaid-root');
            if (root) {
                root.removeAttribute('data-processed');
                root.textContent = newContent;
                initMermaidView(false);
            }
            showToast('已修改图表文本并更新');
        }
        function onBlur(evt) {
            if (evt && evt.relatedTarget && wrap.contains(evt.relatedTarget)) return;
            setTimeout(() => {
                if (!committed && !wrap.contains(document.activeElement)) commit();
            }, 60);
        }

        bar.querySelector('[data-act="save"]').addEventListener('mousedown', (ev) => { ev.preventDefault(); commit(); });
        bar.querySelector('[data-act="cancel"]').addEventListener('mousedown', (ev) => { ev.preventDefault(); cancel(); });
        input.addEventListener('keydown', function(evt) {
            if ((isMultiline && evt.key === 'Enter' && (evt.ctrlKey || evt.metaKey)) || (!isMultiline && evt.key === 'Enter')) {
                evt.preventDefault();
                commit();
            } else if (evt.key === 'Escape') {
                evt.preventDefault();
                cancel();
            }
        });
        input.addEventListener('blur', onBlur);

        setTimeout(() => { input.focus({ preventScroll: true }); input.select(); }, 20);
    });
};

// Global shortcuts for editing & Zen Fullscreen
window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        postAct('TOGGLE_PREVIEW');
        return;
    }
    if ((e.ctrlKey || e.metaKey) && e.altKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        postAct('FORMAT_DOCUMENT');
        return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        if (window.__isEditing) {
            e.preventDefault();
            window.saveAndExitEditMode();
            return;
        }
    }
    if (e.key === 'F2') {
        e.preventDefault();
        if (window.__isEditing) window.saveAndExitEditMode();
        else window.enterEditMode();
        return;
    }
    if (e.key === 'F11' || (e.altKey && e.key === 'Enter')) {
        e.preventDefault();
        window.toggleZenFullscreen();
        return;
    }
    if (e.key === 'Escape') {
        const modal = document.getElementById('csv-delim-modal');
        if (modal && modal.style.display !== 'none') {
            e.preventDefault();
            window.closeCsvDelimModal();
            return;
        }
        if (window.__isEditing) {
            e.preventDefault();
            window.cancelEditMode();
            return;
        }
        if (document.body.classList.contains('zen-fullscreen')) {
            e.preventDefault();
            window.toggleZenFullscreen(false);
            return;
        }
    }
    if (e.key === 'Enter') {
        const modal = document.getElementById('csv-delim-modal');
        if (modal && modal.style.display !== 'none') {
            e.preventDefault();
            window.applyCsvDelimChange();
            return;
        }
    }
});

// ==================== ZEN FULLSCREEN CONTROLLER ====================
const ICON_ZEN_MAXIMIZE = `<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3'/></svg>`;
const ICON_ZEN_MINIMIZE = `<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3'/></svg>`;

window.syncFullScreenState = function(isFull) {
    if (isFull) {
        document.body.classList.add('zen-fullscreen');
        const btn = document.getElementById('btn-zen-fullscreen');
        if (btn) {
            btn.innerHTML = ICON_ZEN_MINIMIZE + '<span>还原</span>';
            btn.title = '退出全屏 (快捷键 Esc / F11)';
        }
        showToast('已进入全屏展示 (按 Esc 或 F11 退出)');
    } else {
        document.body.classList.remove('zen-fullscreen');
        const topbar = document.getElementById('omni-topbar');
        if (topbar) topbar.classList.remove('zen-revealed');
        const btn = document.getElementById('btn-zen-fullscreen');
        if (btn) {
            btn.innerHTML = ICON_ZEN_MAXIMIZE + '<span>全屏</span>';
            btn.title = '全屏沉浸展示 (快捷键 F11 / Alt+Enter)';
        }
        showToast('已退出全屏展示');
    }
    setTimeout(() => {
        window.dispatchEvent(new Event('resize'));
    }, 60);
};

window.toggleZenFullscreen = function(force) {
    const isZen = document.body.classList.contains('zen-fullscreen');
    const target = (typeof force === 'boolean') ? force : !isZen;
    window.syncFullScreenState(target);
    postAct(target ? 'ENTER_FULLSCREEN' : 'EXIT_FULLSCREEN');
};

let zenHideTimer = null;
window.addEventListener('mousemove', (e) => {
    if (!document.body.classList.contains('zen-fullscreen')) return;
    const topbar = document.getElementById('omni-topbar');
    if (!topbar) return;
    if (e.clientY <= 55) {
        topbar.classList.add('zen-revealed');
        if (zenHideTimer) clearTimeout(zenHideTimer);
    } else if (e.clientY > 100) {
        if (!zenHideTimer) {
            zenHideTimer = setTimeout(() => {
                topbar.classList.remove('zen-revealed');
                zenHideTimer = null;
            }, 300);
        }
    }
});

// ==================== SMOOTH LOADER & RECOGNITION CONTROLLER ====================
let loaderTimer = null;
let globalLoadingTimer = null;

window.prepareDocumentTransition = function() {
    document.body.classList.add('doc-transitioning');
    const el = document.getElementById('omni-global-loading');
    if (el) {
        const tEl = document.getElementById('global-loading-title');
        const sEl = document.getElementById('global-loading-sub');
        if (tEl) tEl.textContent = '正在切换预览...';
        if (sEl) sEl.textContent = '即将呈现新文档视图';
        el.classList.add('instant-cover');
        el.classList.remove('hidden');
    }
    const l = document.getElementById('top-loader');
    if (l) l.classList.add('active');
};

window.showGlobalLoading = function(title, sub) {
    const el = document.getElementById('omni-global-loading');
    if (el) {
        const tEl = document.getElementById('global-loading-title');
        const sEl = document.getElementById('global-loading-sub');
        if (tEl && title) tEl.textContent = title;
        if (sEl && sub) sEl.textContent = sub;
        el.classList.remove('hidden');
    }
    const l = document.getElementById('top-loader');
    const d = document.getElementById('pulse-dot');
    if (l) l.classList.add('active');
    if (d) d.classList.add('busy');
    if (globalLoadingTimer) clearTimeout(globalLoadingTimer);
    // 5 秒超时防死锁保护
    globalLoadingTimer = setTimeout(() => { window.hideGlobalLoading(); }, 5000);
};

window.hideGlobalLoading = function() {
    if (globalLoadingTimer) {
        clearTimeout(globalLoadingTimer);
        globalLoadingTimer = null;
    }
    document.body.classList.remove('doc-transitioning');
    const el = document.getElementById('omni-global-loading');
    if (el) {
        requestAnimationFrame(() => {
            el.classList.remove('instant-cover');
            el.classList.add('hidden');
        });
    }
    const l = document.getElementById('top-loader');
    const d = document.getElementById('pulse-dot');
    if (l) setTimeout(() => { l.classList.remove('active'); }, 180);
    if (d) setTimeout(() => { d.classList.remove('busy'); }, 180);
};

window.startLoader = function(hint) {
    window.showGlobalLoading(hint || '正在智能解析与渲染文档视图...');
    const b = document.getElementById('badge-text');
    const d = document.getElementById('pulse-dot');
    if (b) {
        if (!b.getAttribute('data-origin-text')) b.setAttribute('data-origin-text', b.textContent);
        b.textContent = '识别中...';
    }
    if (d) d.classList.add('busy');

    if (loaderTimer) clearTimeout(loaderTimer);
    loaderTimer = setTimeout(() => { window.finishLoader(); }, 4000);
};

window.finishLoader = function(fmtLabel) {
    window.hideGlobalLoading();
    if (loaderTimer) clearTimeout(loaderTimer);

    const d = document.getElementById('pulse-dot');
    if (d) d.classList.remove('busy');

    const b = document.getElementById('badge-text');
    if (b) {
        if (fmtLabel) {
            b.textContent = fmtLabel.includes('|') ? fmtLabel : (fmtLabel + ' | 已就绪');
        } else {
            const orig = b.getAttribute('data-origin-text');
            if (orig && b.textContent.includes('...')) b.textContent = orig;
        }
    }

    const badge = document.getElementById('topbar-badge');
    if (badge) {
        badge.classList.remove('badge-spring-animate');
        void badge.offsetWidth;
        badge.classList.add('badge-spring-animate');
    }
};

window.startRecognition = function(hint) {
    window.startLoader(hint || '智能识别数据结构中...');
};

window.finishRecognition = function(fmtLabel) {
    window.finishLoader(fmtLabel);
};

function setBadgeStatus(statusText) {
    const b = document.getElementById('badge-text');
    if (b && statusText) b.textContent = statusText;
    else {
        const legacy = document.getElementById('topbar-badge');
        if (legacy && statusText && !b) legacy.textContent = statusText;
    }
}

function showToast(msg) {
    const t = document.getElementById('toast-container');
    if (!t) return;
    t.textContent = msg || '已复制到剪贴板';
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 1600);
}

window.syncAutoCollapseState = function(enabled) {
    const btn = document.getElementById('btn-auto-collapse');
    if (!btn) return;
    btn.classList.toggle('active', !!enabled);
    btn.title = enabled
        ? '自动收折：已开启（切换至纯文本/源码等无富预览文档时自动收起侧边栏，点击关闭）'
        : '自动收折：已关闭（切换至任意文档时保持侧边栏展开，点击开启）';
};

function copyTextToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast()).catch(() => fallbackCopy(text));
    } else {
        fallbackCopy(text);
    }
}

function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(); } catch(e){}
    document.body.removeChild(ta);
}

function escapeHtml(str) {
    return String(str).replace(/&/g, '&amp;')
                      .replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;')
                      .replace(/"/g, '&quot;')
                      .replace(/'/g, '&#39;');
}

// ==================== JSON VIEW LOGIC (专业树状层级与内联类型) ====================
const JSON_CHEVRON_SVG = `<svg class='tree-arrow' viewBox='0 0 24 24' width='13' height='13' fill='none' stroke='currentColor' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='9 18 15 12 9 6'></polyline></svg>`;
const JSON_SPACER_HTML = `<span class='tree-spacer'></span>`;
const JSON_COPY_SVG = `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><rect x='9' y='9' width='13' height='13' rx='2'></rect><path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'></path></svg>`;

function makeJsonCopyBtn(val) {
    let serialized = '';
    try {
        serialized = typeof val === 'string' ? val : JSON.stringify(val);
    } catch(e) {
        serialized = String(val);
    }
    const safe = encodeURIComponent(serialized);
    return `<div class='json-actions'><button class='json-copy-btn' data-copy='${safe}' onclick='copyJsonNodeVal(event, this)' title='复制此项内容'>${JSON_COPY_SVG}<span>复制</span></button></div>`;
}

window.copyJsonNodeVal = function(e, btn) {
    e.stopPropagation();
    e.preventDefault();
    const raw = btn.getAttribute('data-copy');
    if (raw !== null) {
        let text = decodeURIComponent(raw);
        try {
            if (text.startsWith('{') || text.startsWith('[')) {
                text = JSON.stringify(JSON.parse(text), null, 2);
            }
        } catch(err) {}
        copyTextToClipboard(text);
        showToast('已复制节点内容');
    }
};

function buildJsonTreeHtml(val, keyName, isArrayChild, path = []) {
    let keyPrefix = '';
    const pathStr = encodeURIComponent(JSON.stringify(path));
    const parentPathStr = encodeURIComponent(JSON.stringify(path.slice(0, -1)));

    if (isArrayChild) {
        keyPrefix = `<span class='json-idx'>[${keyName}]</span><span class='json-colon'>:</span>`;
    } else if (keyName !== undefined) {
        keyPrefix = `<span class='json-key' data-key='${escapeHtml(keyName)}' data-parent-path='${parentPathStr}' ondblclick='startEditJsonKey(this)' title='双击修改键名'>"${escapeHtml(keyName)}"</span><span class='json-colon'>:</span>`;
    }

    if (val === null) {
        return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-null' data-path='${pathStr}' ondblclick='startEditJsonVal(this)' title='双击修改数值'>null</span><span class='type-tag type-null'>null</span></div>${makeJsonCopyBtn('null')}</div>`;
    }
    if (typeof val === 'boolean') {
        return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-bool' data-path='${pathStr}' ondblclick='startEditJsonVal(this)' title='双击修改数值'>${val}</span><span class='type-tag type-bool'>bool</span></div>${makeJsonCopyBtn(String(val))}</div>`;
    }
    if (typeof val === 'number') {
        return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-num' data-path='${pathStr}' ondblclick='startEditJsonVal(this)' title='双击修改数值'>${val}</span><span class='type-tag type-num'>number</span></div>${makeJsonCopyBtn(String(val))}</div>`;
    }
    if (typeof val === 'string') {
        return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-str' data-path='${pathStr}' ondblclick='startEditJsonVal(this)' title='双击修改文本'>"${escapeHtml(val)}"</span><span class='type-tag type-str'>string</span></div>${makeJsonCopyBtn(val)}</div>`;
    }
    if (Array.isArray(val)) {
        if (val.length === 0) {
            return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-bracket'>[ ]</span><span class='type-tag type-arr'>array[0]</span></div>${makeJsonCopyBtn('[]')}</div>`;
        }
        let items = val.map((item, idx) => buildJsonTreeHtml(item, idx, true, path.concat([idx]))).join('');
        return `<details open><summary><div class='json-main'>${JSON_CHEVRON_SVG}${keyPrefix}<span class='json-bracket'>[ ]</span><span class='json-summary-tag'>${val.length} 项</span><span class='type-tag type-arr'>array</span></div>${makeJsonCopyBtn(val)}</summary><div class='json-node-children'>${items}</div></details>`;
    }
    if (typeof val === 'object') {
        const keys = Object.keys(val);
        if (keys.length === 0) {
            return `<div class='json-row'><div class='json-main'>${JSON_SPACER_HTML}${keyPrefix}<span class='json-bracket'>{ }</span><span class='type-tag type-obj'>object{0}</span></div>${makeJsonCopyBtn('{}')}</div>`;
        }
        let items = keys.map(k => buildJsonTreeHtml(val[k], k, false, path.concat([k]))).join('');
        return `<details open><summary><div class='json-main'>${JSON_CHEVRON_SVG}${keyPrefix}<span class='json-bracket'>{ }</span><span class='json-summary-tag'>${keys.length} 属性</span><span class='type-tag type-obj'>object</span></div>${makeJsonCopyBtn(val)}</summary><div class='json-node-children'>${items}</div></details>`;
    }
    return '';
}

// ==================== IN-PLACE JSON & YAML EDITING ====================
function getJsonValByPath(path) {
    let target = window.__PARSED_JSON__;
    for (let i = 0; i < path.length; i++) {
        if (target == null) return null;
        target = target[path[i]];
    }
    return target;
}

function setJsonValByPath(path, newVal) {
    if (!path || path.length === 0) {
        window.__PARSED_JSON__ = newVal;
        return;
    }
    let target = window.__PARSED_JSON__;
    for (let i = 0; i < path.length - 1; i++) {
        target = target[path[i]];
    }
    target[path[path.length - 1]] = newVal;
}

function syncJsonOrYamlAfterEdit() {
    if (window.__DOC_FORMAT__ === 'yaml') {
        if (window.jsyaml && window.jsyaml.dump) {
            const dumped = window.jsyaml.dump(window.__PARSED_JSON__, { indent: 2, lineWidth: -1 });
            window.__RAW_YAML__ = dumped;
            window.omniTriggerChange(dumped, false);
        }
        initYamlView();
    } else {
        const formatted = JSON.stringify(window.__PARSED_JSON__, null, 2);
        window.__RAW_JSON__ = formatted;
        window.omniTriggerChange(formatted, false);
        initJsonView();
    }
}

function initJsonOrYamlView() {
    if (window.__DOC_FORMAT__ === 'yaml') initYamlView();
    else initJsonView();
}

window.startEditJsonVal = function(spanEl) {
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input')) return;
    const pathStr = spanEl.getAttribute('data-path');
    if (!pathStr) return;
    const path = JSON.parse(decodeURIComponent(pathStr));
    let currentVal = getJsonValByPath(path);
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'json-inline-input';
    input.value = currentVal === null ? 'null' : String(currentVal);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const rawVal = input.value.trim();
        let parsedVal = rawVal;
        if (rawVal === 'null') parsedVal = null;
        else if (rawVal === 'true') parsedVal = true;
        else if (rawVal === 'false') parsedVal = false;
        else if (!isNaN(Number(rawVal)) && rawVal !== '') parsedVal = Number(rawVal);

        if (parsedVal === currentVal) {
            initJsonOrYamlView();
            return;
        }

        setJsonValByPath(path, parsedVal);
        syncJsonOrYamlAfterEdit();
    }

    input.__COMMIT__ = commit;
    input.__CANCEL__ = function() { committed = true; initJsonOrYamlView(); };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        if (e.key === 'Escape') { e.preventDefault(); input.__CANCEL__(); }
    });
    input.addEventListener('blur', commit);
};

window.startEditJsonKey = function(spanEl) {
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input')) return;
    const parentPathStr = spanEl.getAttribute('data-parent-path');
    const oldKey = spanEl.getAttribute('data-key');
    if (parentPathStr === null || oldKey === null) return;
    const parentPath = JSON.parse(decodeURIComponent(parentPathStr));

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'json-inline-input';
    input.value = oldKey;
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newKey = input.value.trim();
        if (newKey && newKey !== oldKey) {
            let parentObj = getJsonValByPath(parentPath);
            if (parentObj && typeof parentObj === 'object' && !Array.isArray(parentObj)) {
                const newObj = {};
                for (let k in parentObj) {
                    if (k === oldKey) newObj[newKey] = parentObj[k];
                    else newObj[k] = parentObj[k];
                }
                if (parentPath.length === 0) window.__PARSED_JSON__ = newObj;
                else setJsonValByPath(parentPath, newObj);
                syncJsonOrYamlAfterEdit();
                return;
            }
        }
        initJsonOrYamlView();
    }

    input.__COMMIT__ = commit;
    input.__CANCEL__ = function() { committed = true; initJsonOrYamlView(); };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); commit(); }
        if (e.key === 'Escape') { e.preventDefault(); input.__CANCEL__(); }
    });
    input.addEventListener('blur', commit);
};

function initJsonView() {
    const root = document.getElementById('json-root');
    if (!root || window.__RAW_JSON__ === undefined) return;
    try {
        window.__PARSED_JSON__ = JSON.parse(window.__RAW_JSON__);
        root.innerHTML = buildJsonTreeHtml(window.__PARSED_JSON__, undefined, false, []);
        updateJsonNodeCount();
    } catch (err) {
        root.innerHTML = `<div class='json-err'><strong>JSON 语法解析失败：</strong><br/>${escapeHtml(err.message)}</div>`;
    }
}

window.toggleJsonTypes = function() {
    const root = document.getElementById('json-root') || document.getElementById('yaml-root');
    const btn = document.getElementById('btn-toggle-types');
    const tag = document.getElementById('types-action-tag') || (btn ? btn.querySelector('.item-action-tag') : null);
    if (!root || !btn) return;
    const willShow = root.classList.contains('hide-types');
    if (willShow) {
        root.classList.remove('hide-types');
        btn.classList.add('active');
        if (tag) { tag.textContent = '已显示'; tag.classList.remove('is-off'); }
        showToast('已显示数据类型');
    } else {
        root.classList.add('hide-types');
        btn.classList.remove('active');
        if (tag) { tag.textContent = '已隐藏'; tag.classList.add('is-off'); }
        showToast('已隐藏数据类型');
    }
};

window.expandAllJson = function() {
    const details = document.querySelectorAll('#json-root details, #yaml-root details');
    details.forEach(d => d.open = true);
    showToast('已展开全部分支 (' + details.length + ' 个)');
};

window.collapseAllJson = function() {
    const details = document.querySelectorAll('#json-root details, #yaml-root details');
    details.forEach(d => d.open = false);
    const first = document.querySelector('#json-root details, #yaml-root details');
    if (first) first.open = true;
    showToast('已折叠全部分支');
};

window.copyFormattedJson = function() {
    if (window.__RAW_JSON__ !== undefined) {
        try {
            const obj = JSON.parse(window.__RAW_JSON__);
            copyTextToClipboard(JSON.stringify(obj, null, 2));
            showToast('已复制格式化 JSON');
        } catch(e) {
            copyTextToClipboard(window.__RAW_JSON__);
            showToast('已复制原始 JSON 文本');
        }
    } else {
        showToast('无可用 JSON 数据');
    }
};

window.filterJsonTree = function(query) {
    const q = (query || '').toLowerCase().trim();
    const root = document.getElementById('json-root') || document.getElementById('yaml-root');
    if (!root) return;
    if (!q) {
        root.querySelectorAll('.json-row, details').forEach(r => r.style.display = '');
        updateJsonNodeCount();
        return;
    }
    let matches = 0;
    root.querySelectorAll('.json-row').forEach(r => r.style.display = 'none');
    root.querySelectorAll('details').forEach(d => d.style.display = 'none');

    root.querySelectorAll('.json-row, summary').forEach(el => {
        const txt = el.textContent.toLowerCase();
        if (txt.includes(q)) {
            matches++;
            if (el.classList.contains('json-row')) {
                el.style.display = '';
            }
            let p = el.parentElement;
            while (p && p.id !== 'json-root' && p.id !== 'yaml-root') {
                if (p.tagName.toLowerCase() === 'details') {
                    p.style.display = '';
                    p.open = true;
                }
                p = p.parentElement;
            }
        }
    });
    const stats = document.getElementById('json-stats');
    if (stats) stats.textContent = `匹配 ${matches} 项`;
};

function updateJsonNodeCount() {
    const root = document.getElementById('json-root') || document.getElementById('yaml-root');
    const stats = document.getElementById('json-stats');
    if (root && stats) {
        const totalRows = root.querySelectorAll('.json-row').length;
        const totalDetails = root.querySelectorAll('details').length;
        stats.textContent = `共 ${totalRows + totalDetails} 个节点`;
    }
}

// ==================== XML 全景交互引擎 (结构树、表格透视、标准转 JSON) ====================
window.__XML_VIEW_MODE__ = 'tree'; // 'tree' | 'grid' | 'json'
window.__XML_ATTR_MODE__ = 'badge';  // 'badge' | 'inline' | 'hide'
window.__XML_SHOW_CLOSING_TAGS__ = false;
window.__ACTIVE_XML_XPATH__ = '';
window.__ACTIVE_XML_PATH__ = [];
window.__XML_SEARCH_MATCHES__ = [];
window.__XML_SEARCH_INDEX__ = -1;
window.__XML_GRID_SORT_COL__ = -1;
window.__XML_GRID_SORT_ASC__ = true;
window.__XML_PARSED_JSON__ = null;
window.__XML_JSON_MODE__ = 'code';
window.__XML_FORMATTED_JSON_STR__ = '';

// 切换 XML 子视图模式 (结构树 / 表格透视 / 转 JSON)
window.switchXmlSubView = function(mode) {
    window.__XML_VIEW_MODE__ = mode;
    ['tree', 'grid', 'json'].forEach(m => {
        const btn = document.getElementById(`btn-xml-mode-${m}`);
        if (btn) btn.classList.toggle('active', m === mode);
    });

    const treeWrap = document.getElementById('xml-tree-wrap');
    const gridWrap = document.getElementById('xml-grid-wrap');
    const jsonWrap = document.getElementById('xml-json-wrap');

    if (mode === 'tree') {
        if (treeWrap) treeWrap.style.display = 'block';
        if (gridWrap) gridWrap.style.display = 'none';
        if (jsonWrap) jsonWrap.style.display = 'none';
        initXmlView();
    } else if (mode === 'grid') {
        if (treeWrap) treeWrap.style.display = 'none';
        if (gridWrap) gridWrap.style.display = 'block';
        if (jsonWrap) jsonWrap.style.display = 'none';
        initXmlGridView();
    } else if (mode === 'json') {
        if (treeWrap) treeWrap.style.display = 'none';
        if (gridWrap) gridWrap.style.display = 'none';
        if (jsonWrap) jsonWrap.style.display = 'block';
        initXmlJsonView();
    }
};

window.toggleXmlClosingTags = function() {
    window.__XML_SHOW_CLOSING_TAGS__ = !window.__XML_SHOW_CLOSING_TAGS__;
    const root = document.getElementById('xml-root');
    const txt = document.getElementById('txt-closing-tags-mode');
    if (root) {
        root.classList.toggle('show-closing-tags', window.__XML_SHOW_CLOSING_TAGS__);
    }
    if (txt) {
        txt.textContent = window.__XML_SHOW_CLOSING_TAGS__ ? '隐藏闭合行' : '显示闭合行';
    }
    showToast(window.__XML_SHOW_CLOSING_TAGS__ ? '已展示闭合标签行' : '已采用现代紧凑排版');
};

function initXmlView(targetFlashPath) {
    const root = document.getElementById('xml-root');
    if (!root || window.__RAW_XML__ === undefined) return;

    // 记录当前已展开节点的路径集合
    const openPaths = new Set();
    root.querySelectorAll('details.xml-node[open]').forEach(d => {
        const p = d.getAttribute('data-xml-path');
        if (p) openPaths.add(p);
    });
    const hasPrevState = root.querySelectorAll('details.xml-node').length > 0;

    try {
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(window.__RAW_XML__, 'text/xml');
        const parseErr = xmlDoc.getElementsByTagName('parsererror');
        if (parseErr.length > 0) {
            root.innerHTML = `<div class='json-err'><strong>XML 语法解析失败：</strong><br/>${escapeHtml(parseErr[0].textContent)}</div>`;
            return;
        }
        window.__XML_DOC__ = xmlDoc;

        let prologHtml = '';
        const rawTrimmed = (window.__RAW_XML__ || '').trim();
        const prologMatch = rawTrimmed.match(/^<\?xml[^>]*\?>/i);
        if (prologMatch) {
            prologHtml = `<div class='xml-prolog'>${escapeHtml(prologMatch[0])}</div>`;
        }

        root.classList.toggle('show-closing-tags', !!window.__XML_SHOW_CLOSING_TAGS__);
        const rootTag = xmlDoc.documentElement ? xmlDoc.documentElement.tagName : 'root';
        const initialXpath = '/' + rootTag;
        const treeHtml = buildXmlNodeHtml(xmlDoc.documentElement, [], initialXpath, 0, openPaths, hasPrevState);
        root.innerHTML = prologHtml + treeHtml;
        updateXmlStats();

        // 初始化默认面包屑
        updateXmlBreadcrumb(initialXpath, []);

        if (targetFlashPath) {
            const targetEl = root.querySelector(`[data-xml-path='${targetFlashPath}']`);
            if (targetEl) {
                targetEl.classList.add('xml-just-edited');
                setTimeout(() => targetEl.classList.remove('xml-just-edited'), 1600);
            }
        }
    } catch (err) {
        root.innerHTML = `<div class='json-err'><strong>XML 解析异常：</strong><br/>${escapeHtml(err.message)}</div>`;
    }
}

function getXmlMeaningfulChildren(node) {
    const list = [];
    if (!node || !node.childNodes) return list;
    for (let i = 0; i < node.childNodes.length; i++) {
        const c = node.childNodes[i];
        if (c.nodeType === Node.ELEMENT_NODE ||
            c.nodeType === Node.CDATA_SECTION_NODE ||
            c.nodeType === Node.COMMENT_NODE) {
            list.push(c);
        } else if (c.nodeType === Node.TEXT_NODE) {
            if (c.nodeValue && c.nodeValue.trim().length > 0) {
                list.push(c);
            }
        }
    }
    return list;
}

function getXmlNodeByPath(pathArr) {
    if (!window.__XML_DOC__) return null;
    let curr = window.__XML_DOC__.documentElement;
    if (!curr) return null;
    for (let i = 0; i < pathArr.length; i++) {
        const idx = pathArr[i];
        const children = getXmlMeaningfulChildren(curr);
        if (idx < 0 || idx >= children.length) return null;
        curr = children[idx];
    }
    return curr;
}

function buildXmlNodeHtml(node, pathArr, xpathStr, depth, openPaths, hasPrevState) {
    if (!node) return '';
    const pathStr = pathArr.join(',');

    if (node.nodeType === Node.COMMENT_NODE) {
        return `<div class='xml-comment-row' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' onclick='selectXmlNode(this, event)'>
            <span class='xml-spacer'></span>
            <span class='xml-comment' ondblclick='startEditXmlComment(this, event)' title='双击就地修改注释'>&lt;!-- ${escapeHtml(node.nodeValue)} --&gt;</span>
        </div>`;
    }
    if (node.nodeType === Node.CDATA_SECTION_NODE) {
        return `<div class='xml-cdata-row' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' onclick='selectXmlNode(this, event)'>
            <span class='xml-spacer'></span>
            <span class='xml-cdata-badge'>CDATA</span>
            <span class='xml-cdata-content' ondblclick='startEditXmlCData(this, event)' title='双击就地修改 CDATA 内容'>${escapeHtml(node.nodeValue)}</span>
        </div>`;
    }
    if (node.nodeType === Node.TEXT_NODE) {
        const txt = node.nodeValue.trim();
        if (!txt) return '';
        return `<div class='xml-leaf-row' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' onclick='selectXmlNode(this, event)'>
            <span class='xml-spacer'></span>
            <span class='xml-text-val' ondblclick='startEditXmlText(this, event)' title='双击就地修改文本'>${escapeHtml(txt)}</span>
        </div>`;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const tag = node.tagName;
    const hasAttrs = node.attributes && node.attributes.length > 0;
    let attrHtml = '';
    if (hasAttrs) {
        attrHtml = '<span class=\'xml-attr-list\'>';
        for (let i = 0; i < node.attributes.length; i++) {
            const a = node.attributes[i];
            attrHtml += ` <span class='xml-attr' data-attr-name='${escapeHtml(a.name)}'>` +
                `<span class='xml-attr-name' ondblclick='startEditXmlAttrName(this, event)' title='双击修改属性名'>${escapeHtml(a.name)}</span>` +
                `<span class='xml-eq'>=</span>` +
                `<span class='xml-quote'>&quot;</span>` +
                `<span class='xml-attr-val' ondblclick='startEditXmlAttrVal(this, event)' title='双击修改属性值'>${escapeHtml(a.value)}</span>` +
                `<span class='xml-quote'>&quot;</span>` +
                `</span>`;
        }
        attrHtml += '</span>';
    }

    const children = getXmlMeaningfulChildren(node);

    // 自闭合叶子节点 (无任何子元素/文本)
    if (children.length === 0) {
        const tagDisplay = `<span class='xml-bracket'>&lt;</span><span class='xml-tag-name' ondblclick='startEditXmlTagName(this, event)' title='双击修改标签名'>${escapeHtml(tag)}</span>${attrHtml}<span class='xml-bracket'> /&gt;</span>`;

        return `<div class='xml-leaf-row' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' onclick='selectXmlNode(this, event)'>
            <span class='xml-spacer'></span>
            <span class='xml-line-content'>${tagDisplay}</span>
            <div class='xml-row-tools'>
                <button class='xml-tool-btn' data-xpath='${escapeHtml(xpathStr)}' onclick='copyXmlXPath(this, event)' title='复制此节点 XPath 路径'>XPath</button>
                <button class='xml-tool-btn' data-path='${pathStr}' onclick='copyXmlNodeXml(this, event)' title='复制此节点完整 XML'>复制</button>
            </div>
        </div>`;
    }

    // 单行纯文本/CDATA 叶子节点 (仅 1 个文本或 CDATA 子项)
    if (children.length === 1 && (children[0].nodeType === Node.TEXT_NODE || children[0].nodeType === Node.CDATA_SECTION_NODE)) {
        const onlyChild = children[0];
        const isCData = onlyChild.nodeType === Node.CDATA_SECTION_NODE;
        const childPathStr = (pathArr.concat([0])).join(',');
        const valHtml = isCData
            ? `<span class='xml-cdata-badge' style='margin-left:4px;'>CDATA</span><span class='xml-cdata-content' data-xml-path='${childPathStr}' ondblclick='startEditXmlCData(this, event)' title='双击修改 CDATA 内容'>${escapeHtml(onlyChild.nodeValue)}</span>`
            : `<span class='xml-text-val' data-xml-path='${childPathStr}' ondblclick='startEditXmlText(this, event)' title='双击就地修改文本'>${escapeHtml(onlyChild.nodeValue.trim())}</span>`;

        const contentDisplay = `<span class='xml-bracket'>&lt;</span><span class='xml-tag-name' ondblclick='startEditXmlTagName(this, event)' title='双击修改标签名'>${escapeHtml(tag)}</span>${attrHtml}<span class='xml-bracket'>&gt;</span>${valHtml}<span class='xml-bracket'>&lt;/</span><span class='xml-tag-name' ondblclick='startEditXmlTagName(this, event)' title='双击修改标签名'>${escapeHtml(tag)}</span><span class='xml-bracket'>&gt;</span>`;

        return `<div class='xml-leaf-row' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' onclick='selectXmlNode(this, event)'>
            <span class='xml-spacer'></span>
            <span class='xml-line-content'>${contentDisplay}</span>
            <div class='xml-row-tools'>
                <button class='xml-tool-btn' data-xpath='${escapeHtml(xpathStr)}' onclick='copyXmlXPath(this, event)' title='复制此节点 XPath 路径'>XPath</button>
                <button class='xml-tool-btn' data-path='${pathStr}' onclick='copyXmlNodeXml(this, event)' title='复制此节点完整 XML'>复制</button>
            </div>
        </div>`;
    }

    // 复合节点：具有子节点
    const isOpen = hasPrevState ? openPaths.has(pathStr) : true;
    let childrenHtml = '';
    const tagCounts = {};
    for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        let subXpath = xpathStr;
        if (ch.nodeType === Node.ELEMENT_NODE) {
            const cTag = ch.tagName;
            tagCounts[cTag] = (tagCounts[cTag] || 0) + 1;
            subXpath = `${xpathStr}/${cTag}[${tagCounts[cTag]}]`;
        }
        childrenHtml += buildXmlNodeHtml(ch, pathArr.concat([i]), subXpath, depth + 1, openPaths, hasPrevState);
    }

    const headDisplay = `<span class='xml-bracket'>&lt;</span><span class='xml-tag-name' ondblclick='startEditXmlTagName(this, event)' title='双击修改标签名'>${escapeHtml(tag)}</span>${attrHtml}<span class='xml-bracket xml-open-bracket'>&gt;</span><span class='xml-collapsed-preview'><span class='xml-ellipsis'>...</span><span class='xml-bracket'>&lt;/</span><span class='xml-tag-name'>${escapeHtml(tag)}</span><span class='xml-bracket'>&gt;</span></span>`;

    return `<details class='xml-node' data-xml-path='${pathStr}' data-xpath='${escapeHtml(xpathStr)}' data-depth='${depth}' ${isOpen ? 'open' : ''}>
        <summary class='xml-summary' onclick='selectXmlNode(this, event)'>
            <svg class='xml-chevron' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2'><polyline points='9 18 15 12 9 6'></polyline></svg>
            <span class='xml-line-content'>${headDisplay}</span>
            <span class='xml-badge'>${children.length} 个子项</span>
            <div class='xml-row-tools'>
                <button class='xml-tool-btn' data-xpath='${escapeHtml(xpathStr)}' onclick='copyXmlXPath(this, event)' title='复制此节点 XPath 路径'>XPath</button>
                <button class='xml-tool-btn' data-path='${pathStr}' onclick='copyXmlNodeXml(this, event)' title='复制此节点完整 XML'>复制</button>
            </div>
        </summary>
        <div class='xml-node-children'>
            ${childrenHtml}
        </div>
        <div class='xml-close-tag-row'>
            <span class='xml-spacer'></span>
            <span class='xml-line-content'><span class='xml-bracket'>&lt;/</span><span class='xml-tag-name' ondblclick='startEditXmlTagName(this, event)' title='双击修改标签名'>${escapeHtml(tag)}</span><span class='xml-bracket'>&gt;</span></span>
        </div>
    </details>`;
}

// ==================== 节点选中与实时 XPath 面包屑系统 ====================
window.selectXmlNode = function(el, e) {
    if (e && e.target && (e.target.tagName === 'INPUT' || e.target.closest('.xml-row-tools'))) {
        return;
    }
    const row = el.closest('[data-xpath]') || el;
    if (!row) return;

    const root = document.getElementById('xml-root');
    if (root) {
        root.querySelectorAll('.xml-node-focused').forEach(n => n.classList.remove('xml-node-focused'));
    }
    row.classList.add('xml-node-focused');
    window.__ACTIVE_XML_NODE__ = row;

    const xpath = row.getAttribute('data-xpath') || '';
    const pathAttr = row.getAttribute('data-xml-path') || '';
    window.__ACTIVE_XML_XPATH__ = xpath;
    window.__ACTIVE_XML_PATH__ = pathAttr ? pathAttr.split(',').map(Number) : [];

    updateXmlBreadcrumb(xpath, window.__ACTIVE_XML_PATH__);
};

function updateXmlBreadcrumb(xpath, pathArr) {
    const breadcrumbEl = document.getElementById('xml-breadcrumbs');
    if (!breadcrumbEl) return;

    if (!xpath || xpath === '/') {
        breadcrumbEl.innerHTML = `<span class='crumb-item active' onclick='jumpToXmlPath([])'>/ (根节点)</span>`;
        return;
    }

    const parts = xpath.split('/').filter(p => p.length > 0);
    let html = `<span class='crumb-item' onclick='jumpToXmlPath([])'>/</span>`;
    let accumPath = '';

    parts.forEach((p, idx) => {
        accumPath += '/' + p;
        const isLast = idx === parts.length - 1;
        const activeCls = isLast ? ' active' : '';
        const clickTarget = accumPath;
        html += `<span class='crumb-sep'>›</span><span class='crumb-item${activeCls}' title='点击定位到此节点' data-xpath='${escapeHtml(clickTarget)}' onclick='jumpToCrumbNode(this)'>${escapeHtml(p)}</span>`;
    });

    breadcrumbEl.innerHTML = html;
}

window.jumpToCrumbNode = function(el) {
    const xp = el.getAttribute('data-xpath');
    if (xp) jumpToXPath(xp);
};

window.jumpToXPath = function(targetXpath) {
    const root = document.getElementById('xml-root');
    if (!root) return;
    const targetEl = root.querySelector(`[data-xpath='${targetXpath}']`);
    if (targetEl) {
        let p = targetEl.parentElement;
        while (p && p.id !== 'xml-root') {
            if (p.tagName && p.tagName.toLowerCase() === 'details') {
                p.open = true;
            }
            p = p.parentElement;
        }
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        selectXmlNode(targetEl);
        targetEl.classList.add('xml-just-edited');
        setTimeout(() => targetEl.classList.remove('xml-just-edited'), 1500);
    }
};

window.jumpToXmlPath = function(pathArr) {
    const root = document.getElementById('xml-root');
    if (!root) return;
    const pathStr = pathArr.join(',');
    const targetEl = root.querySelector(`[data-xml-path='${pathStr}']`) || root.firstElementChild;
    if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        selectXmlNode(targetEl);
    }
};

window.copyActiveXPath = function() {
    const xpath = window.__ACTIVE_XML_XPATH__ || '/';
    copyTextToClipboard(xpath);
    showToast('已复制 XPath: ' + xpath);
};

window.copyActiveNodeXml = function() {
    if (window.__ACTIVE_XML_NODE__) {
        const pathAttr = window.__ACTIVE_XML_NODE__.getAttribute('data-xml-path');
        if (pathAttr !== null) {
            copyXmlNodeXml(pathAttr);
            return;
        }
    }
    if (window.__RAW_XML__) {
        copyFormattedXml();
    }
};

// ==================== 折叠层级控制系统 ====================
window.expandXmlToDepth = function(targetDepth) {
    const root = document.getElementById('xml-root');
    if (!root) return;
    root.querySelectorAll('details.xml-node').forEach(d => {
        const depthAttr = d.getAttribute('data-depth');
        const dDepth = depthAttr !== null ? parseInt(depthAttr, 10) : 0;
        d.open = dDepth < targetDepth;
    });
    showToast(`已展开至第 ${targetDepth} 层级`);
};

window.expandAllXml = function() {
    const root = document.getElementById('xml-root');
    if (root) {
        root.querySelectorAll('details.xml-node').forEach(d => d.open = true);
        showToast('已全部展开 XML 节点');
    }
};

window.collapseAllXml = function() {
    const root = document.getElementById('xml-root');
    if (root) {
        root.querySelectorAll('details.xml-node').forEach(d => d.open = false);
        showToast('已全部折叠 XML 节点');
    }
};

window.toggleXmlAttributes = function() {
    const root = document.getElementById('xml-root');
    const txt = document.getElementById('txt-attr-mode');
    if (!root) return;

    if (root.classList.contains('badge-attrs')) {
        root.classList.remove('badge-attrs');
        root.classList.add('hide-attrs');
        if (txt) txt.textContent = '隐藏属性';
        showToast('已隐藏属性列表');
    } else if (root.classList.contains('hide-attrs')) {
        root.classList.remove('hide-attrs');
        if (txt) txt.textContent = '内联属性';
        showToast('已切换至紧凑内联属性');
    } else {
        root.classList.add('badge-attrs');
        if (txt) txt.textContent = '属性徽章';
        showToast('已开启属性独立徽章视图');
    }
};

// ==================== 模式 2: 表格透视视图引擎 (XML Data Grid) ====================
function initXmlGridView() {
    if (!window.__XML_DOC__) {
        try {
            window.__XML_DOC__ = (new DOMParser()).parseFromString(window.__RAW_XML__ || '', 'text/xml');
        } catch { return; }
    }
    const doc = window.__XML_DOC__;
    if (!doc || !doc.documentElement) return;

    // 统计所有元素及其出现频次和子节点特征
    const tagCounts = {};
    const tagHasComplex = {};
    function scanTags(node) {
        if (node.nodeType === Node.ELEMENT_NODE) {
            const t = node.tagName;
            tagCounts[t] = (tagCounts[t] || 0) + 1;
            if ((node.attributes && node.attributes.length > 0) || node.children.length > 0) {
                tagHasComplex[t] = true;
            }
            for (let i = 0; i < node.childNodes.length; i++) {
                scanTags(node.childNodes[i]);
            }
        }
    }
    scanTags(doc.documentElement);

    const selector = document.getElementById('xml-grid-selector');
    const content = document.getElementById('xml-grid-content');
    if (!selector || !content) return;
    selector.innerHTML = '';

    const sortedTags = Object.keys(tagCounts).sort((a, b) => {
        const countA = tagCounts[a], countB = tagCounts[b];
        const complexA = tagHasComplex[a] ? 1 : 0, complexB = tagHasComplex[b] ? 1 : 0;
        if (complexB !== complexA) return complexB - complexA;
        return countB - countA;
    });

    if (sortedTags.length === 0) {
        content.innerHTML = '<div class=\'xml-empty-card\'><div class=\'xml-empty-title\'>未检测到可结构化的 XML 实体</div><div class=\'xml-empty-desc\'>当前文档可能为空或格式异常，请在【结构树】中查看原始结构。</div></div>';
        return;
    }

    sortedTags.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t;
        const count = tagCounts[t];
        const isRepeated = count > 1 ? ' [重复集合]' : '';
        opt.textContent = `<${t}> (${count} 条记录)${isRepeated}`;
        selector.appendChild(opt);
    });

    // 优先选择出现频次最高且频次 >= 2 的业务实体；若无重复实体，选中第一个
    const bestTarget = sortedTags.find(t => tagCounts[t] >= 2 && tagHasComplex[t]) || sortedTags[0];
    selector.value = bestTarget;

    const maxFreq = tagCounts[sortedTags[0]];
    const banner = document.getElementById('xml-grid-hint-banner');
    if (banner) {
        if (maxFreq <= 1) {
            banner.innerHTML = '<span class=\'hint-icon\'>[提示]</span><span class=\'hint-text\'>当前文档为单例配置层级（如 POM/配置单），暂无重复实体集合；已为您提取选中节点字段，可点击上方下拉框切换。</span>';
        } else {
            banner.innerHTML = '<span class=\'hint-icon\'>[透视]</span><span class=\'hint-text\'>表格透视已自动识别重复实体集合：点击表头可升降序排序，双击单元格快速复制内容，支持一键导出到 Excel/WPS。</span>';
        }
    }

    renderXmlSelectedGrid(bestTarget);
}

window.renderXmlSelectedGrid = function(tagName) {
    const content = document.getElementById('xml-grid-content');
    const stats = document.getElementById('xml-grid-stats');
    if (!content || !window.__XML_DOC__) return;

    const elements = Array.from(window.__XML_DOC__.getElementsByTagName(tagName));
    if (elements.length === 0) {
        content.innerHTML = '<div class=\'xml-empty-card\'><div class=\'xml-empty-title\'>该实体暂无数据项</div><div class=\'xml-empty-desc\'>可尝试在上方下拉框中切换其他实体标签。</div></div>';
        return;
    }

    // 动态收集所有列名 (Attributes + 纯文本子元素)
    const attrSet = new Set();
    const childSet = new Set();

    elements.forEach(el => {
        if (el.attributes) {
            for (let i = 0; i < el.attributes.length; i++) {
                attrSet.add('@' + el.attributes[i].name);
            }
        }
        const ch = getXmlMeaningfulChildren(el);
        ch.forEach(c => {
            if (c.nodeType === Node.ELEMENT_NODE) {
                const subCh = getXmlMeaningfulChildren(c);
                if (subCh.length <= 1) {
                    childSet.add(c.tagName);
                }
            }
        });
    });

    const headers = Array.from(attrSet).concat(Array.from(childSet));
    if (headers.length === 0) headers.push('文本内容');

    // 提取数据行
    let rows = elements.map(el => {
        return headers.map(h => {
            if (h.startsWith('@')) {
                const aName = h.slice(1);
                return el.getAttribute(aName) || '';
            } else if (h === '文本内容') {
                return el.textContent.trim();
            } else {
                const targetCh = Array.from(el.children).find(c => c.tagName === h);
                return targetCh ? targetCh.textContent.trim() : '';
            }
        });
    });

    // 排序处理
    if (window.__XML_GRID_SORT_COL__ >= 0 && window.__XML_GRID_SORT_COL__ < headers.length) {
        const colIdx = window.__XML_GRID_SORT_COL__;
        const asc = window.__XML_GRID_SORT_ASC__;
        rows.sort((a, b) => {
            const va = (a[colIdx] || '').trim(), vb = (b[colIdx] || '').trim();
            const na = parseFloat(va), nb = parseFloat(vb);
            if (!isNaN(na) && !isNaN(nb)) return asc ? na - nb : nb - na;
            return asc ? va.localeCompare(vb) : vb.localeCompare(va);
        });
    }

    window.__CURRENT_XML_GRID__ = { headers, rows, tagName };
    if (stats) stats.textContent = `共 ${rows.length} 条记录 · ${headers.length} 个字段`;

    let tableHtml = `<table class='xml-grid-table'><thead><tr><th class='xml-grid-num-col'>#</th>`;
    headers.forEach((h, idx) => {
        const sortArrow = window.__XML_GRID_SORT_COL__ === idx ? (window.__XML_GRID_SORT_ASC__ ? ' ▲' : ' ▼') : '';
        tableHtml += `<th onclick='sortXmlGrid(${idx})'>${escapeHtml(h)}${sortArrow}</th>`;
    });
    tableHtml += `</tr></thead><tbody>`;

    rows.forEach((r, rIdx) => {
        tableHtml += `<tr><td class='xml-grid-num-col'>${rIdx + 1}</td>`;
        r.forEach(val => {
            tableHtml += `<td title='${escapeHtml(val)}' ondblclick='copyGridCellText(this)'>${escapeHtml(val)}</td>`;
        });
        tableHtml += `</tr>`;
    });
    tableHtml += `</tbody></table>`;
    content.innerHTML = tableHtml;
};

window.copyGridCellText = function(tdEl) {
    if (!tdEl) return;
    const text = tdEl.textContent || '';
    copyTextToClipboard(text);
    showToast('已复制单元格内容');
};

window.sortXmlGrid = function(colIdx) {
    if (window.__XML_GRID_SORT_COL__ === colIdx) {
        window.__XML_GRID_SORT_ASC__ = !window.__XML_GRID_SORT_ASC__;
    } else {
        window.__XML_GRID_SORT_COL__ = colIdx;
        window.__XML_GRID_SORT_ASC__ = true;
    }
    if (window.__CURRENT_XML_GRID__) {
        renderXmlSelectedGrid(window.__CURRENT_XML_GRID__.tagName);
    }
};

window.exportXmlGridAsCsv = function() {
    if (!window.__CURRENT_XML_GRID__) return;
    const { headers, rows } = window.__CURRENT_XML_GRID__;
    const lines = [];
    lines.push(headers.join('\t'));
    rows.forEach(r => lines.push(r.map(v => v.replace(/\t/g, ' ')).join('\t')));
    const tsv = lines.join('\r\n');
    copyTextToClipboard(tsv);
    showToast('已复制表格数据 (制表符格式，可直接粘贴至 Excel/WPS)');
};

// ==================== 模式 3: 标准 XML 转 JSON 引擎 ====================
window.switchXmlJsonSubMode = function(subMode) {
    window.__XML_JSON_MODE__ = subMode;
    const btnCode = document.getElementById('btn-json-view-code');
    const btnTree = document.getElementById('btn-json-view-tree');
    const codeWrap = document.getElementById('xml-json-code-view');
    const treeWrap = document.getElementById('xml-json-tree-view');

    if (btnCode) btnCode.classList.toggle('active', subMode === 'code');
    if (btnTree) btnTree.classList.toggle('active', subMode === 'tree');
    if (codeWrap) codeWrap.style.display = subMode === 'code' ? 'block' : 'none';
    if (treeWrap) treeWrap.style.display = subMode === 'tree' ? 'block' : 'none';
};

function initXmlJsonView() {
    if (!window.__XML_DOC__) {
        try {
            window.__XML_DOC__ = (new DOMParser()).parseFromString(window.__RAW_XML__ || '', 'text/xml');
        } catch (err) {
            const codeEl = document.getElementById('xml-json-code-content');
            if (codeEl) codeEl.textContent = 'XML 解析失败：' + err.message;
            return;
        }
    }

    try {
        const jsonObj = convertXmlToJson(window.__XML_DOC__.documentElement);
        window.__XML_PARSED_JSON__ = jsonObj;
        const formattedJson = JSON.stringify(jsonObj, null, 2);
        window.__XML_FORMATTED_JSON_STR__ = formattedJson;

        // 统计信息
        const lineCount = formattedJson.split('\n').length;
        const charCount = formattedJson.length;
        const sizeText = charCount < 1024 ? (charCount + ' 字符') : ((charCount / 1024).toFixed(1) + ' KB');
        const statsEl = document.getElementById('xml-json-stats');
        if (statsEl) statsEl.textContent = `共 ${lineCount} 行 · ${sizeText}`;

        // 渲染代码高亮视图
        const codeEl = document.getElementById('xml-json-code-content');
        if (codeEl) {
            codeEl.innerHTML = syntaxHighlightJson(formattedJson);
        }

        // 渲染树状交互视图
        const treeContainer = document.getElementById('xml-json-tree-view');
        if (treeContainer) {
            treeContainer.innerHTML = renderJsonViewerHtml(jsonObj, 0);
        }
    } catch (ex) {
        const codeEl = document.getElementById('xml-json-code-content');
        if (codeEl) codeEl.textContent = 'XML 转 JSON 失败：' + ex.message;
    }
}

function convertXmlToJson(rootNode) {
    if (!rootNode) return null;

    function parseVal(str) {
        if (typeof str !== 'string') return str;
        const s = str.trim();
        if (s === 'true') return true;
        if (s === 'false') return false;
        if (s === 'null') return null;
        if (/^-?\d+(\.\d+)?$/.test(s) && !/^0\d+/.test(s)) {
            const n = Number(s);
            if (!isNaN(n)) return n;
        }
        return str;
    }

    function parseNode(el) {
        if (el.nodeType === Node.TEXT_NODE) {
            return parseVal(el.nodeValue.trim());
        }
        if (el.nodeType === Node.CDATA_SECTION_NODE) {
            return el.nodeValue;
        }

        const obj = {};
        let hasAttrs = false;

        if (el.attributes && el.attributes.length > 0) {
            for (let i = 0; i < el.attributes.length; i++) {
                const attr = el.attributes[i];
                obj['@' + attr.name] = parseVal(attr.value);
                hasAttrs = true;
            }
        }

        const children = getXmlMeaningfulChildren(el);
        if (children.length === 1 && (children[0].nodeType === Node.TEXT_NODE || children[0].nodeType === Node.CDATA_SECTION_NODE)) {
            const rawVal = children[0].nodeValue.trim();
            const val = parseVal(rawVal);
            if (!hasAttrs) {
                return val;
            } else {
                obj['value'] = val;
                return obj;
            }
        }

        children.forEach(ch => {
            if (ch.nodeType === Node.ELEMENT_NODE) {
                const tag = ch.tagName;
                const childVal = parseNode(ch);
                if (obj[tag] === undefined) {
                    obj[tag] = childVal;
                } else if (Array.isArray(obj[tag])) {
                    obj[tag].push(childVal);
                } else {
                    obj[tag] = [obj[tag], childVal];
                }
            }
        });

        if (Object.keys(obj).length === 0) {
            return '';
        }
        return obj;
    }

    const rootTag = rootNode.tagName || 'root';
    const rootData = parseNode(rootNode);
    const result = {};
    result[rootTag] = rootData;
    return result;
}

function syntaxHighlightJson(json) {
    if (!json) return '';
    json = json.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return json.replace(/(\x22(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\x22\\])*\x22(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g, function (match) {
        let cls = 'json-num';
        if (/^\x22/.test(match)) {
            if (/:$/.test(match)) {
                cls = 'json-key';
            } else {
                cls = 'json-str';
            }
        } else if (/true|false/.test(match)) {
            cls = 'json-bool';
        } else if (/null/.test(match)) {
            cls = 'json-null';
        }
        return '<span class=\'' + cls + '\'>' + match + '</span>';
    });
}

function renderJsonViewerHtml(val, depth) {
    if (val === null) return `<span class='json-null'>null</span>`;
    if (typeof val === 'boolean') return `<span class='json-bool'>${val}</span>`;
    if (typeof val === 'number') return `<span class='json-num'>${val}</span>`;
    if (typeof val === 'string') return `<span class='json-str'>&quot;${escapeHtml(val)}&quot;</span>`;

    if (Array.isArray(val)) {
        if (val.length === 0) return `<span>[]</span>`;
        let itemsHtml = '';
        val.forEach((item, idx) => {
            itemsHtml += `<div class='json-tree-row'><span class='json-key'>[${idx}]</span>: ${renderJsonViewerHtml(item, depth + 1)}</div>`;
        });
        return `<details class='json-details' ${depth < 2 ? 'open' : ''}><summary class='json-summary'><span class='json-bracket'>[</span> <span class='stats-tag'>${val.length} 项</span> <span class='json-bracket'>]</span></summary><div class='json-nested'>${itemsHtml}</div></details>`;
    }

    if (typeof val === 'object') {
        const keys = Object.keys(val);
        if (keys.length === 0) return `<span>{}</span>`;
        let propsHtml = '';
        keys.forEach(k => {
            const isAttr = k.startsWith('@');
            const keyCls = isAttr ? 'json-key xml-attr-name' : 'json-key';
            propsHtml += `<div class='json-tree-row'><span class='${keyCls}'>&quot;${escapeHtml(k)}&quot;</span>: ${renderJsonViewerHtml(val[k], depth + 1)}</div>`;
        });
        return `<details class='json-details' ${depth < 2 ? 'open' : ''}><summary class='json-summary'><span class='json-bracket'>{</span> <span class='stats-tag'>${keys.length} 属性</span> <span class='json-bracket'>}</span></summary><div class='json-nested'>${propsHtml}</div></details>`;
    }
    return escapeHtml(String(val));
}

window.copyXmlAsJson = function() {
    if (window.__XML_FORMATTED_JSON_STR__) {
        copyTextToClipboard(window.__XML_FORMATTED_JSON_STR__);
        showToast('已复制标准格式化 JSON 文本');
    } else if (window.__XML_PARSED_JSON__) {
        const jsonText = JSON.stringify(window.__XML_PARSED_JSON__, null, 2);
        copyTextToClipboard(jsonText);
        showToast('已复制标准格式化 JSON 文本');
    }
};

// ==================== 就地编辑与双向同步逻辑 (In-Place XML Editors) ====================
function createXmlInlineEditor(oldVal, allowMultiline) {
    const valStr = oldVal == null ? '' : String(oldVal);
    const useTextarea = allowMultiline && (valStr.indexOf('\n') >= 0 || valStr.length > 72);
    if (useTextarea) {
        const ta = document.createElement('textarea');
        ta.className = 'xml-inline-textarea';
        ta.spellcheck = false;
        ta.value = valStr;
        ta.title = 'Ctrl+Enter 保存 · Esc 取消';
        const fitHeight = () => {
            ta.style.height = 'auto';
            ta.style.height = Math.min(320, Math.max(54, ta.scrollHeight + 4)) + 'px';
        };
        ta.addEventListener('input', fitHeight);
        setTimeout(fitHeight, 0);
        ta.__IS_MULTILINE__ = true;
        return ta;
    }
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'xml-inline-input';
    input.value = valStr;
    const fitWidth = () => {
        const len = Math.max(valStr.length, input.value.length);
        input.style.width = Math.min(480, Math.max(76, len * 8 + 26)) + 'px';
    };
    fitWidth();
    input.addEventListener('input', fitWidth);
    input.__IS_MULTILINE__ = false;
    return input;
}

function bindXmlInlineEditorEvents(editor, commit, cancel) {
    editor.__COMMIT__ = commit;
    editor.__CANCEL__ = cancel;
    editor.addEventListener('keydown', (evt) => {
        if (evt.key === 'Escape') { evt.preventDefault(); cancel(); return; }
        if (editor.__IS_MULTILINE__) {
            if (evt.ctrlKey && evt.key === 'Enter') { evt.preventDefault(); commit(); }
        } else {
            if (evt.key === 'Enter') { evt.preventDefault(); commit(); }
        }
    });
    editor.addEventListener('blur', commit);
}

window.startEditXmlAttrVal = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const rowEl = spanEl.closest('[data-xml-path]');
    const attrEl = spanEl.closest('.xml-attr');
    if (!rowEl || !attrEl) return;
    const pathArr = rowEl.getAttribute('data-xml-path').split(',').map(Number);
    const attrName = attrEl.getAttribute('data-attr-name');
    const oldVal = spanEl.textContent;

    const input = createXmlInlineEditor(oldVal, false);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newVal = input.value;
        if (newVal !== oldVal) {
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode && targetNode.setAttribute) {
                targetNode.setAttribute(attrName, newVal);
                syncXmlAfterEdit(rowEl.getAttribute('data-xml-path'));
                showToast('已更新属性 [' + attrName + ']');
                return;
            }
        }
        spanEl.textContent = oldVal;
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = oldVal; });
};

window.startEditXmlAttrName = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const rowEl = spanEl.closest('[data-xml-path]');
    const attrEl = spanEl.closest('.xml-attr');
    if (!rowEl || !attrEl) return;
    const pathArr = rowEl.getAttribute('data-xml-path').split(',').map(Number);
    const oldAttrName = attrEl.getAttribute('data-attr-name');

    const input = createXmlInlineEditor(oldAttrName, false);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newAttrName = input.value.trim();
        if (newAttrName && newAttrName !== oldAttrName) {
            if (!/^[a-zA-Z_:][a-zA-Z0-9.\-_:]*$/.test(newAttrName)) {
                showToast('属性名不合法，已还原为 [' + oldAttrName + ']');
                spanEl.textContent = oldAttrName;
                return;
            }
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode && targetNode.hasAttribute && targetNode.hasAttribute(oldAttrName)) {
                const val = targetNode.getAttribute(oldAttrName);
                targetNode.removeAttribute(oldAttrName);
                targetNode.setAttribute(newAttrName, val);
                syncXmlAfterEdit(rowEl.getAttribute('data-xml-path'));
                showToast('已重命名属性为 [' + newAttrName + ']');
                return;
            }
        }
        spanEl.textContent = oldAttrName;
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = oldAttrName; });
};

window.startEditXmlText = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const pathAttr = spanEl.getAttribute('data-xml-path') || spanEl.closest('[data-xml-path]')?.getAttribute('data-xml-path');
    if (!pathAttr) return;
    const pathArr = pathAttr.split(',').map(Number);
    const oldText = spanEl.textContent;

    const input = createXmlInlineEditor(oldText, true);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    if (!input.__IS_MULTILINE__) input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newText = input.value;
        if (newText !== oldText) {
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode) {
                if (targetNode.nodeType === Node.TEXT_NODE) {
                    targetNode.nodeValue = newText;
                } else if (targetNode.nodeType === Node.ELEMENT_NODE) {
                    targetNode.textContent = newText;
                }
                syncXmlAfterEdit(pathAttr);
                showToast('已更新节点文本内容');
                return;
            }
        }
        spanEl.textContent = oldText;
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = oldText; });
};

window.startEditXmlCData = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const pathAttr = spanEl.getAttribute('data-xml-path') || spanEl.closest('[data-xml-path]')?.getAttribute('data-xml-path');
    if (!pathAttr) return;
    const pathArr = pathAttr.split(',').map(Number);
    const oldText = spanEl.textContent;

    const input = createXmlInlineEditor(oldText, true);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    if (!input.__IS_MULTILINE__) input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newText = input.value;
        if (newText !== oldText) {
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode && (targetNode.nodeType === Node.CDATA_SECTION_NODE || targetNode.data !== undefined)) {
                targetNode.data = newText;
                syncXmlAfterEdit(pathAttr);
                showToast('已更新 CDATA 区块内容');
                return;
            }
        }
        spanEl.textContent = oldText;
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = oldText; });
};

window.startEditXmlComment = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const rowEl = spanEl.closest('[data-xml-path]');
    if (!rowEl) return;
    const pathArr = rowEl.getAttribute('data-xml-path').split(',').map(Number);
    const rawComment = spanEl.textContent.replace(/^<!--\s*/, '').replace(/\s*-->$/, '');

    const input = createXmlInlineEditor(rawComment, true);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    if (!input.__IS_MULTILINE__) input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newText = input.value;
        if (newText !== rawComment) {
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode && targetNode.nodeType === Node.COMMENT_NODE) {
                targetNode.nodeValue = newText;
                syncXmlAfterEdit(rowEl.getAttribute('data-xml-path'));
                showToast('已更新 XML 注释');
                return;
            }
        }
        spanEl.textContent = '<!-- ' + rawComment + ' -->';
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = '<!-- ' + rawComment + ' -->'; });
};

window.startEditXmlTagName = function(spanEl, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, spanEl);
    if (spanEl.querySelector('input, textarea')) return;
    const rowEl = spanEl.closest('[data-xml-path]');
    if (!rowEl) return;
    const pathArr = rowEl.getAttribute('data-xml-path').split(',').map(Number);
    const oldTag = spanEl.textContent;

    const input = createXmlInlineEditor(oldTag, false);
    spanEl.textContent = '';
    spanEl.appendChild(input);
    input.focus();
    input.select();

    let committed = false;
    function commit() {
        if (committed) return;
        committed = true;
        const newTag = input.value.trim();
        if (newTag && newTag !== oldTag) {
            if (!/^[a-zA-Z_:][a-zA-Z0-9.\-_:]*$/.test(newTag)) {
                showToast('标签名不合法，已还原为 <' + oldTag + '>');
                spanEl.textContent = oldTag;
                return;
            }
            const targetNode = getXmlNodeByPath(pathArr);
            if (targetNode && targetNode.nodeType === Node.ELEMENT_NODE) {
                const newElement = window.__XML_DOC__.createElement(newTag);
                for (let i = 0; i < targetNode.attributes.length; i++) {
                    const attr = targetNode.attributes[i];
                    newElement.setAttribute(attr.name, attr.value);
                }
                while (targetNode.firstChild) {
                    newElement.appendChild(targetNode.firstChild);
                }
                if (targetNode.parentNode) {
                    targetNode.parentNode.replaceChild(newElement, targetNode);
                }
                syncXmlAfterEdit(rowEl.getAttribute('data-xml-path'));
                showToast('已重命名标签为 <' + newTag + '>');
                return;
            }
        }
        spanEl.textContent = oldTag;
    }
    bindXmlInlineEditorEvents(input, commit, function() { committed = true; spanEl.textContent = oldTag; });
};

function syncXmlAfterEdit(targetFlashPath) {
    if (!window.__XML_DOC__) return;
    const serializer = new XMLSerializer();
    const rawXml = serializer.serializeToString(window.__XML_DOC__);
    const beautified = formatXmlString(rawXml);
    window.__RAW_XML__ = beautified;
    window.__RAW_DOC_CONTENT__ = beautified;
    window.omniTriggerChange(beautified, true);
    initXmlView(targetFlashPath);
}

window.formatXmlString = function(xml) {
    if (!xml) return '';
    // 保护 CDATA 区块内部不被标签换行正则拆散
    const cdataStore = [];
    xml = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, (m) => {
        const idx = cdataStore.length;
        cdataStore.push(m);
        return '__OMNI_CDATA_' + idx + '__';
    });
    let formatted = '';
    let pad = 0;
    const tab = '  ';
    xml = xml.replace(/(>)(<)(\/*)/g, '$1\r\n$2$3');
    const lines = xml.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        let line = lines[i].trim();
        if (!line) continue;
        if (line.match(/^<\/\w/)) {
            pad = Math.max(0, pad - 1);
        }
        formatted += tab.repeat(pad) + line + '\r\n';
        if (line.match(/^<[a-zA-Z0-9_\-:]+[^>]*[^\/]>.*$/) && !line.includes('</') && !line.startsWith('<?') && !line.startsWith('<!')) {
            pad++;
        }
    }
    let result = formatted.trim();
    if (cdataStore.length > 0) {
        result = result.replace(/__OMNI_CDATA_(\d+)__/g, (_, i) => cdataStore[Number(i)]);
    }
    return result;
};

window.copyXmlXPath = function(btnOrXpath, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const xpath = typeof btnOrXpath === 'string' ? btnOrXpath : (btnOrXpath.getAttribute('data-xpath') || '');
    if (xpath) {
        copyTextToClipboard(xpath);
        showToast('已复制 XPath: ' + xpath);
    }
};

window.copyXmlNodeXml = function(btnOrPath, e) {
    if (e) { e.preventDefault(); e.stopPropagation(); }
    const pathStr = typeof btnOrPath === 'string' ? btnOrPath : (btnOrPath.getAttribute('data-path') || '');
    if (!pathStr) return;
    const pathArr = pathStr.split(',').map(Number);
    const targetNode = getXmlNodeByPath(pathArr);
    if (targetNode) {
        const serializer = new XMLSerializer();
        const nodeXml = formatXmlString(serializer.serializeToString(targetNode));
        copyTextToClipboard(nodeXml);
        showToast('已复制该节点 XML 源码');
    }
};

window.copyFormattedXml = function() {
    if (window.__RAW_XML__ !== undefined) {
        const formatted = formatXmlString(window.__RAW_XML__);
        copyTextToClipboard(formatted);
        showToast('已复制格式化后的 XML 文本');
    }
};

// ==================== 搜索与键盘高亮跳转导航 ====================
window.filterXmlTree = function(query) {
    const q = (query || '').toLowerCase().trim();
    const root = document.getElementById('xml-root');
    const clearBtn = document.getElementById('xml-clear-search');
    if (clearBtn) clearBtn.style.display = q ? 'inline-flex' : 'none';
    if (!root) return;

    window.__XML_SEARCH_MATCHES__ = [];
    window.__XML_SEARCH_INDEX__ = -1;

    if (!q) {
        root.querySelectorAll('.xml-node, .xml-leaf-row, .xml-cdata-row, .xml-comment-row').forEach(r => {
            r.style.display = '';
            r.classList.remove('xml-match-focused');
        });
        updateXmlStats();
        return;
    }

    root.querySelectorAll('.xml-leaf-row, .xml-cdata-row, .xml-comment-row').forEach(r => r.style.display = 'none');
    root.querySelectorAll('details.xml-node').forEach(d => d.style.display = 'none');

    root.querySelectorAll('.xml-summary, .xml-leaf-row, .xml-cdata-row, .xml-comment-row').forEach(el => {
        const txt = el.textContent.toLowerCase();
        if (txt.includes(q)) {
            window.__XML_SEARCH_MATCHES__.push(el);
            el.style.display = '';
            let p = el.parentElement;
            while (p && p.id !== 'xml-root') {
                if (p.tagName && p.tagName.toLowerCase() === 'details') {
                    p.style.display = '';
                    p.open = true;
                }
                p = p.parentElement;
            }
        }
    });

    const stats = document.getElementById('xml-stats');
    if (stats) {
        stats.textContent = `匹配 ${window.__XML_SEARCH_MATCHES__.length} 项`;
    }

    if (window.__XML_SEARCH_MATCHES__.length > 0) {
        focusXmlSearchMatch(0);
    }
};

window.handleXmlSearchKey = function(evt) {
    if (evt.key === 'Escape') {
        clearXmlFilter();
    } else if (evt.key === 'Enter') {
        evt.preventDefault();
        if (window.__XML_SEARCH_MATCHES__.length === 0) return;
        const nextIdx = evt.shiftKey
            ? (window.__XML_SEARCH_INDEX__ - 1 + window.__XML_SEARCH_MATCHES__.length) % window.__XML_SEARCH_MATCHES__.length
            : (window.__XML_SEARCH_INDEX__ + 1) % window.__XML_SEARCH_MATCHES__.length;
        focusXmlSearchMatch(nextIdx);
    }
};

function focusXmlSearchMatch(idx) {
    if (idx < 0 || idx >= window.__XML_SEARCH_MATCHES__.length) return;
    window.__XML_SEARCH_INDEX__ = idx;
    window.__XML_SEARCH_MATCHES__.forEach((el, i) => {
        el.classList.toggle('xml-match-focused', i === idx);
    });
    const targetEl = window.__XML_SEARCH_MATCHES__[idx];
    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    selectXmlNode(targetEl);

    const stats = document.getElementById('xml-stats');
    if (stats) {
        stats.textContent = `第 ${idx + 1} / ${window.__XML_SEARCH_MATCHES__.length} 项`;
    }
}

window.clearXmlFilter = function() {
    const input = document.getElementById('xml-filter');
    if (input) input.value = '';
    filterXmlTree('');
};

function updateXmlStats() {
    const root = document.getElementById('xml-root');
    const stats = document.getElementById('xml-stats');
    if (root && stats) {
        const totalNodes = root.querySelectorAll('.xml-leaf-row, details.xml-node').length;
        stats.textContent = `共 ${totalNodes} 个节点`;
    }
}

// ==================== CODE OVERVIEW TOGGLE LOGIC ====================
window.toggleCodeMirrorDisplay = function() {
    const root = document.getElementById('code-viewer-root');
    const btn = document.getElementById('btn-toggle-code-mirror');
    if (!root) return;
    const isHidden = root.style.display === 'none';
    if (isHidden) {
        root.style.display = 'block';
        if (btn) btn.innerHTML = `<span>收起代码预览</span>`;
    } else {
        root.style.display = 'none';
        if (btn) btn.innerHTML = `<span>展开代码着色预览</span>`;
    }
};

// ==================== CSV VIEW LOGIC (支持就地单元格编辑与同步) ====================
let csvSortCol = -1, csvSortAsc = true;
let csvEdited = false;

function renderCsvGrid(filterText = '') {
    const root = document.getElementById('csv-root');
    const rows = window.__CSV_ROWS__;
    if (!root || !rows || rows.length === 0) return;
    const headers = rows[0];
    let bodyRows = rows.slice(1);
    if (filterText) {
        const q = filterText.toLowerCase();
        bodyRows = bodyRows.filter(r => r.some(c => (c || '').toLowerCase().includes(q)));
    }
    if (csvSortCol >= 0) {
        bodyRows.sort((a, b) => {
            const va = (a[csvSortCol] || '').trim(), vb = (b[csvSortCol] || '').trim();
            const na = parseFloat(va), nb = parseFloat(vb);
            if (!isNaN(na) && !isNaN(nb)) return csvSortAsc ? na - nb : nb - na;
            return csvSortAsc ? va.localeCompare(vb) : vb.localeCompare(va);
        });
    }
    const statsEl = document.getElementById('csv-stats');
    const totalRowsCount = rows.length > 0 ? rows.length - 1 : 0;
    const colCount = headers.length;
    if (statsEl) {
        if (filterText && filterText.trim().length > 0) {
            statsEl.innerHTML = `<span class='stats-filtered'>筛选出 ${bodyRows.length} / ${totalRowsCount} 行</span> · ${colCount} 列`;
        } else {
            statsEl.innerHTML = `共 ${totalRowsCount} 行 · ${colCount} 列`;
        }
    }
    const clearBtn = document.getElementById('csv-clear-search');
    if (clearBtn) {
        clearBtn.style.display = filterText && filterText.length > 0 ? 'inline-flex' : 'none';
    }
    let html = '<table><thead><tr><th class="csv-num-col">#</th>';
    headers.forEach((h, idx) => {
        const arrow = csvSortCol === idx ? (csvSortAsc ? ' ▲' : ' ▼') : '';
        html += '<th onclick="sortCsvBy(' + idx + ')">' + escapeHtml(h || ('Col ' + idx)) + arrow + '</th>';
    });
    html += '</tr></thead><tbody>';
    const isEditing = window.__isEditing === true;
    const CSV_DEL_SVG = `<svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='3 6 5 6 21 6'/><path d='M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6'/><path d='M10 11v6'/><path d='M14 11v6'/><path d='M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2'/></svg>`;
    const CSV_PLUS_SVG = `<svg width='13' height='13' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'><line x1='12' y1='5' x2='12' y2='19'/><line x1='5' y1='12' x2='19' y2='12'/></svg>`;
    bodyRows.forEach((r, rIdx) => {
        const realRowIdx = rIdx + 1;
        const delBtn = isEditing ? `<button type='button' class='csv-row-del-btn' onclick='deleteCsvRow(${realRowIdx})' title='删除第 ${realRowIdx} 行'>${CSV_DEL_SVG}</button>` : '';
        html += `<tr><td class='csv-num-col'><div class='csv-row-num-wrap'><span class='csv-row-idx'>${realRowIdx}</span>${delBtn}</div></td>`;
        headers.forEach((_, cIdx) => {
            const cellVal = r[cIdx] || '';
            const isNum = !isNaN(parseFloat(cellVal)) && isFinite(cellVal);
            const align = isNum ? 'text-align:right;' : '';
            const editAttr = isEditing ? 'contenteditable="true"' : 'contenteditable="false"';
            html += '<td ' + editAttr + ' style="' + align + '" ondblclick="startEditCsvCell(this, ' + realRowIdx + ', ' + cIdx + ', event)" onblur="onCsvCellEdited(' + realRowIdx + ', ' + cIdx + ', this.textContent)" onkeydown="handleCsvCellKey(event, ' + realRowIdx + ', ' + cIdx + ')">' + escapeHtml(cellVal) + '</td>';
        });
        html += '</tr>';
    });
    html += '</tbody>';
    if (isEditing) {
        html += `<tfoot><tr class='csv-add-row-tr'><td colspan='${headers.length + 1}' class='csv-add-row-td'><button type='button' class='csv-add-row-footer-btn' onclick='addCsvRow(true)'>${CSV_PLUS_SVG}<span>在末尾添加新行</span></button></td></tr></tfoot>`;
    }
    html += '</table>';
    root.innerHTML = html;
}

window.startEditCsvCell = function(tdEl, rIdx, cIdx, evt) {
    if (evt) {
        evt.preventDefault();
        evt.stopPropagation();
    }
    window.__suppressOutsideClickUntil = Date.now() + 400;
    window.closeAllActiveInPlaceEditors(true, tdEl);
    if (!tdEl || tdEl.classList.contains('csv-cell-in-editing')) return;
    if (window.__isEditing) {
        tdEl.focus();
        return;
    }

    const oldText = tdEl.textContent;
    tdEl.setAttribute('data-original-val', oldText);
    tdEl.contentEditable = 'true';
    tdEl.classList.add('csv-cell-in-editing');
    tdEl.focus();

    try {
        const range = document.createRange();
        range.selectNodeContents(tdEl);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    } catch (err) {}

    let committed = false;
    function finish(save) {
        if (committed) return;
        committed = true;
        delete tdEl.__FINISH__;
        tdEl.contentEditable = 'false';
        tdEl.classList.remove('csv-cell-in-editing');
        tdEl.removeEventListener('blur', onBlur);
        tdEl.removeEventListener('keydown', onKeyDown);

        if (!save) {
            tdEl.textContent = oldText;
            return;
        }
        const newText = tdEl.textContent;
        if (newText !== oldText) {
            if (window.__CSV_ROWS__ && window.__CSV_ROWS__[rIdx]) {
                window.__CSV_ROWS__[rIdx][cIdx] = newText;
                const newCsv = window.serializeCsvRows();
                window.__RAW_DOC_CONTENT__ = newCsv;
                window.omniTriggerChange(newCsv, false);
                showToast('已更新第 ' + rIdx + ' 行第 ' + (cIdx + 1) + ' 列数据');
            }
        }
    }

    tdEl.__FINISH__ = finish;

    function onBlur() {
        finish(true);
    }

    function onKeyDown(e) {
        if (e.key === 'Enter') {
            e.preventDefault();
            finish(true);
            const nextRowCell = document.querySelector('tbody tr:nth-child(' + (rIdx + 1) + ') td:nth-child(' + (cIdx + 2) + ')');
            if (nextRowCell) {
                setTimeout(() => window.startEditCsvCell(nextRowCell, rIdx + 1, cIdx), 30);
            }
        } else if (e.key === 'Tab') {
            e.preventDefault();
            finish(true);
            const nextCell = document.querySelector('tbody tr:nth-child(' + rIdx + ') td:nth-child(' + (cIdx + 3) + ')');
            if (nextCell) {
                setTimeout(() => window.startEditCsvCell(nextCell, rIdx, cIdx + 1), 30);
            } else {
                const nextRowFirstCell = document.querySelector('tbody tr:nth-child(' + (rIdx + 1) + ') td:nth-child(2)');
                if (nextRowFirstCell) {
                    setTimeout(() => window.startEditCsvCell(nextRowFirstCell, rIdx + 1, 0), 30);
                }
            }
        } else if (e.key === 'Escape') {
            e.preventDefault();
            finish(false);
        }
    }

    tdEl.addEventListener('blur', onBlur);
    tdEl.addEventListener('keydown', onKeyDown);
};

window.handleCsvCellKey = function(e, rIdx, cIdx) {
    if (e.key === 'Enter') {
        e.preventDefault();
        e.target.blur();
        const nextRowCell = document.querySelector(`tbody tr:nth-child(${rIdx + 1}) td:nth-child(${cIdx + 2})`);
        if (nextRowCell) nextRowCell.focus();
    } else if (e.key === 'Tab') {
        const nextCell = document.querySelector(`tbody tr:nth-child(${rIdx}) td:nth-child(${cIdx + 3})`);
        if (nextCell) {
            e.preventDefault();
            e.target.blur();
            nextCell.focus();
        } else {
            const nextRowFirstCell = document.querySelector(`tbody tr:nth-child(${rIdx + 1}) td:nth-child(2)`);
            if (nextRowFirstCell) {
                e.preventDefault();
                e.target.blur();
                nextRowFirstCell.focus();
            }
        }
    }
};

window.serializeCsvRows = function() {
    const rows = window.__CSV_ROWS__;
    const delim = window.__CSV_DELIM__ || ',';
    if (!rows) return '';
    const q = String.fromCharCode(34);
    const qq = q + q;
    return rows.map(r => r.map(c => {
        const s = String(c == null ? '' : c);
        if (s.indexOf(delim) >= 0 || s.indexOf(q) >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0) {
            return q + s.split(q).join(qq) + q;
        }
        return s;
    }).join(delim)).join('\r\n');
};

window.onCsvCellEdited = function(rowIdx, colIdx, newText) {
    const rows = window.__CSV_ROWS__;
    if (rows && rows[rowIdx]) {
        const oldText = rows[rowIdx][colIdx] || '';
        if (oldText !== newText) {
            rows[rowIdx][colIdx] = newText;
        }
    }
};

window.addCsvRow = function(focusNewRow) {
    const rows = window.__CSV_ROWS__;
    if (!rows || rows.length === 0) return;
    const colCount = rows[0].length;
    const newRow = new Array(colCount).fill('');
    rows.push(newRow);
    renderCsvGrid();
    if (focusNewRow) {
        setTimeout(() => {
            const lastTr = document.querySelector('#csv-root tbody tr:last-child');
            if (lastTr) {
                lastTr.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                const firstTd = lastTr.querySelector('td[contenteditable="true"]');
                if (firstTd) firstTd.focus();
            }
        }, 30);
    }
    showToast('已在表格末尾新增一行 (点击保存写回)');
};

window.deleteCsvRow = function(rowIdx) {
    const rows = window.__CSV_ROWS__;
    if (!rows || rows.length <= 1) {
        showToast('无法删除最后一行');
        return;
    }
    rows.splice(rowIdx, 1);
    renderCsvGrid();
    showToast('已删除第 ' + rowIdx + ' 行 (点击保存写回)');
};

function parseCsvFallback(text) {
    const delim = window.__CSV_DELIM__ || ',';
    const lines = (text || '').split(/\r?\n/);
    return lines.filter(l => l.length > 0).map(line => {
        let row = [];
        let inQuotes = false;
        let cur = '';
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '\x22') {
                if (inQuotes && line[i+1] === '\x22') { cur += '\x22'; i++; }
                else inQuotes = !inQuotes;
            } else if (ch === delim && !inQuotes) {
                row.push(cur);
                cur = '';
            } else {
                cur += ch;
            }
        }
        row.push(cur);
        return row;
    });
}

window.syncCsvToEditor = function() {
    window.omniFlushSync();
};

window.sortCsvBy = function(colIdx) {
    if (csvSortCol === colIdx) csvSortAsc = !csvSortAsc;
    else { csvSortCol = colIdx; csvSortAsc = true; }
    const filterEl = document.getElementById('csv-filter');
    renderCsvGrid(filterEl ? filterEl.value : '');
};

window.filterCsvTable = function(val) { renderCsvGrid(val); };

window.clearCsvFilter = function() {
    const el = document.getElementById('csv-filter');
    if (el) {
        el.value = '';
        renderCsvGrid('');
        el.focus();
    }
};

window.handleCsvFilterKey = function(e) {
    if (e.key === 'Escape') {
        e.preventDefault();
        window.clearCsvFilter();
    }
};

window.copyCsvAsTable = function() {
    const rows = window.__CSV_ROWS__;
    if (!rows) return;
    const text = rows.map(r => r.join('\t')).join('\n');
    copyTextToClipboard(text);
    showToast('已复制表格数据 (可直接粘贴至 Excel)');
};

// CSV 分隔符更换模态框逻辑
let currentSelectedDelim = window.__CSV_DELIM__ || ',';

function getDelimDisplayName(d) {
    if (d === '\t') return '制表符 ( \\t )';
    if (d === ';') return '分号 ( ; )';
    if (d === '|') return '竖线 ( | )';
    if (d === ',') return '逗号 ( , )';
    return `'${d}' 分隔符`;
}

window.openCsvDelimModal = function() {
    const modal = document.getElementById('csv-delim-modal');
    if (!modal) return;
    const curDelim = window.__CSV_DELIM__ || ',';
    currentSelectedDelim = curDelim;

    const badge = document.getElementById('delim-current-badge');
    if (badge) badge.textContent = getDelimDisplayName(curDelim);

    const customInput = document.getElementById('csv-custom-delim-input');
    const customPreview = document.getElementById('delim-custom-char-preview');
    const customCard = document.getElementById('delim-btn-custom');

    const presets = {
        ',': document.getElementById('delim-card-comma'),
        '\t': document.getElementById('delim-card-tab'),
        ';': document.getElementById('delim-card-semi'),
        '|': document.getElementById('delim-card-pipe')
    };

    document.querySelectorAll('.delim-card').forEach(c => c.classList.remove('active'));

    if (presets[curDelim]) {
        presets[curDelim].classList.add('active');
        if (customInput) customInput.value = '';
        if (customPreview) customPreview.textContent = '?';
    } else {
        if (customCard) customCard.classList.add('active');
        if (customInput) customInput.value = curDelim;
        if (customPreview) customPreview.textContent = curDelim;
    }

    modal.style.display = 'flex';
};

window.closeCsvDelimModal = function() {
    const modal = document.getElementById('csv-delim-modal');
    if (modal) modal.style.display = 'none';
};

window.selectDelimPreset = function(delim) {
    document.querySelectorAll('.delim-card').forEach(b => b.classList.remove('active'));
    let cardId = 'delim-card-comma';
    if (delim === '\t') cardId = 'delim-card-tab';
    else if (delim === ';') cardId = 'delim-card-semi';
    else if (delim === '|') cardId = 'delim-card-pipe';

    const card = document.getElementById(cardId);
    if (card) card.classList.add('active');

    const customInput = document.getElementById('csv-custom-delim-input');
    const customPreview = document.getElementById('delim-custom-char-preview');
    if (customInput) customInput.value = '';
    if (customPreview) customPreview.textContent = '?';

    currentSelectedDelim = delim;
};

window.selectCustomDelimCard = function() {
    document.querySelectorAll('.delim-card').forEach(b => b.classList.remove('active'));
    const customCard = document.getElementById('delim-btn-custom');
    if (customCard) customCard.classList.add('active');

    const customInput = document.getElementById('csv-custom-delim-input');
    if (customInput && customInput.value) {
        currentSelectedDelim = customInput.value.charAt(0);
    }
};

window.onCustomDelimInput = function(val) {
    selectCustomDelimCard();
    const preview = document.getElementById('delim-custom-char-preview');
    if (val && val.length > 0) {
        const ch = val.charAt(0);
        currentSelectedDelim = ch;
        if (preview) preview.textContent = ch;
    } else {
        currentSelectedDelim = '';
        if (preview) preview.textContent = '?';
    }
};

window.applyCsvDelimChange = function() {
    const cur = window.__CSV_DELIM__ || ',';
    const customCard = document.getElementById('delim-btn-custom');
    const isCustomActive = customCard && customCard.classList.contains('active');

    if (isCustomActive) {
        const customInput = document.getElementById('csv-custom-delim-input');
        const val = customInput ? customInput.value.trim() : '';
        if (!val) {
            showToast('请输入有效的自定义分隔字符');
            if (customInput) customInput.focus();
            return;
        }
        currentSelectedDelim = val.charAt(0);
    }

    if (!currentSelectedDelim) currentSelectedDelim = ',';
    if (currentSelectedDelim === cur) {
        showToast('当前已是该分隔符');
        closeCsvDelimModal();
        return;
    }
    const target = currentSelectedDelim === '\t' ? '\\t' : currentSelectedDelim;
    window.__CSV_DELIM__ = currentSelectedDelim;
    postAct('CSV_REPLACE_DELIM:' + target);
    closeCsvDelimModal();
    showToast('已替换分隔符并同步更新');
};

// ==================== MULTI-LANGUAGE CODE BLOCK ENHANCEMENT ====================
const LANG_ICONS = {
    terminal: `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5'><polyline points='4 17 10 11 4 5'></polyline><line x1='12' y1='19' x2='20' y2='19'></line></svg>`,
    code:     `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.5'><polyline points='16 18 22 12 16 6'></polyline><polyline points='8 6 2 12 8 18'></polyline></svg>`,
    database: `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><ellipse cx='12' cy='5' rx='9' ry='3'></ellipse><path d='M21 12c0 1.66-4 3-9 3s-9-1.34-9-3'></path><path d='M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5'></path></svg>`,
    box:      `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><path d='M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z'></path><polyline points='3.27 6.96 12 12.01 20.73 6.96'></polyline><line x1='12' y1='22.08' x2='12' y2='12'></line></svg>`,
    git:      `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><line x1='6' y1='3' x2='6' y2='15'></line><circle cx='18' cy='6' r='3'></circle><circle cx='6' cy='18' r='3'></circle><path d='M18 9a9 9 0 0 1-9 9'></path></svg>`,
    file:     `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><path d='M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z'></path><polyline points='13 2 13 9 20 9'></polyline></svg>`,
    gear:     `<svg width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><circle cx='12' cy='12' r='3'></circle><path d='M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z'></path></svg>`
};

const LANG_THEMES = {
    python:     { name: 'Python',     iconType: 'code',     color: '#3776ab', bgLight: '#eef6fc', bgDark: '#172738' },
    javascript: { name: 'JavaScript', iconType: 'code',     color: '#eab308', bgLight: '#fefce8', bgDark: '#332704' },
    typescript: { name: 'TypeScript', iconType: 'code',     color: '#3178c6', bgLight: '#eff6ff', bgDark: '#142742' },
    csharp:     { name: 'C#',         iconType: 'code',     color: '#9333ea', bgLight: '#faf5ff', bgDark: '#29143d' },
    cpp:        { name: 'C++',        iconType: 'gear',     color: '#0284c7', bgLight: '#f0f9ff', bgDark: '#112a3d' },
    c:          { name: 'C',          iconType: 'gear',     color: '#0284c7', bgLight: '#f0f9ff', bgDark: '#112a3d' },
    java:       { name: 'Java',       iconType: 'code',     color: '#ea580c', bgLight: '#fff7ed', bgDark: '#381c10' },
    rust:       { name: 'Rust',       iconType: 'gear',     color: '#e11d48', bgLight: '#fff1f2', bgDark: '#3b1219' },
    go:         { name: 'Go',         iconType: 'code',     color: '#00add8', bgLight: '#ecfeff', bgDark: '#0e2b34' },
    swift:      { name: 'Swift',      iconType: 'code',     color: '#f97316', bgLight: '#fff7ed', bgDark: '#381c10' },
    kotlin:     { name: 'Kotlin',     iconType: 'code',     color: '#8b5cf6', bgLight: '#f5f3ff', bgDark: '#261947' },
    php:        { name: 'PHP',        iconType: 'code',     color: '#777bb4', bgLight: '#f3f4f9', bgDark: '#212234' },
    ruby:       { name: 'Ruby',       iconType: 'code',     color: '#cc342d', bgLight: '#fef2f2', bgDark: '#351616' },

    html:       { name: 'HTML',       iconType: 'code',     color: '#e34f26', bgLight: '#fff1ee', bgDark: '#3a1912' },
    xml:        { name: 'XML',        iconType: 'file',     color: '#e34f26', bgLight: '#fff1ee', bgDark: '#3a1912' },
    svg:        { name: 'SVG',        iconType: 'code',     color: '#ffb13b', bgLight: '#fffbeb', bgDark: '#382b0e' },
    css:        { name: 'CSS',        iconType: 'code',     color: '#2563eb', bgLight: '#eff6ff', bgDark: '#132442' },
    scss:       { name: 'SCSS',       iconType: 'code',     color: '#c66597', bgLight: '#fdf2f8', bgDark: '#331323' },
    less:       { name: 'LESS',       iconType: 'code',     color: '#1d365d', bgLight: '#f0f4f9', bgDark: '#151e2b' },

    json:       { name: 'JSON',       iconType: 'box',      color: '#059669', bgLight: '#ecfdf5', bgDark: '#0f2f24' },
    yaml:       { name: 'YAML',       iconType: 'file',     color: '#dc2626', bgLight: '#fef2f2', bgDark: '#361414' },
    toml:       { name: 'TOML',       iconType: 'gear',     color: '#64748b', bgLight: '#f1f5f9', bgDark: '#1e293b' },
    ini:        { name: 'INI',        iconType: 'gear',     color: '#64748b', bgLight: '#f1f5f9', bgDark: '#1e293b' },
    sql:        { name: 'SQL',        iconType: 'database', color: '#0891b2', bgLight: '#ecfeff', bgDark: '#0e2b34' },

    bash:       { name: 'Bash',       iconType: 'terminal', color: '#16a34a', bgLight: '#f0fdf4', bgDark: '#0f2918', isTerminal: true },
    sh:         { name: 'Shell',      iconType: 'terminal', color: '#16a34a', bgLight: '#f0fdf4', bgDark: '#0f2918', isTerminal: true },
    zsh:        { name: 'Zsh',        iconType: 'terminal', color: '#16a34a', bgLight: '#f0fdf4', bgDark: '#0f2918', isTerminal: true },
    powershell: { name: 'PowerShell', iconType: 'terminal', color: '#0284c7', bgLight: '#eff6ff', bgDark: '#0c2742', isTerminal: true },
    batch:      { name: 'CMD',        iconType: 'terminal', color: '#64748b', bgLight: '#f8fafc', bgDark: '#1e293b', isTerminal: true },

    diff:       { name: 'Diff',       iconType: 'git',      color: '#10b981', bgLight: '#f0fdf4', bgDark: '#0d281a', isDiff: true },
    dockerfile: { name: 'Docker',     iconType: 'box',      color: '#0284c7', bgLight: '#f0f9ff', bgDark: '#122c42' },
    text:       { name: 'Plain Text', iconType: 'file',     color: '#64748b', bgLight: '#f1f5f9', bgDark: '#1e293b' },
    markdown:   { name: 'Markdown',   iconType: 'file',     color: '#4338ca', bgLight: '#eef2ff', bgDark: '#191c3d' }
};

const LANG_ALIASES = {
    py: 'python',
    js: 'javascript', mjs: 'javascript', cjs: 'javascript',
    ts: 'typescript',
    cs: 'csharp', 'c#': 'csharp',
    'c++': 'cpp', cc: 'cpp', cxx: 'cpp',
    golang: 'go', rs: 'rust', rb: 'ruby', kt: 'kotlin',
    ps: 'powershell', ps1: 'powershell', posh: 'powershell', pwsh: 'powershell',
    cmd: 'batch', bat: 'batch', shell: 'sh',
    txt: 'text', plain: 'text', plaintext: 'text',
    yml: 'yaml', htm: 'html', md: 'markdown', docker: 'dockerfile'
};

function getLanguageInfo(rawLang) {
    const raw = (rawLang || '').toLowerCase().trim();
    const alias = LANG_ALIASES[raw] || raw;
    if (LANG_THEMES[alias]) {
        return Object.assign({ key: alias }, LANG_THEMES[alias]);
    }
    if (alias) {
        return {
            key: alias,
            name: alias.toUpperCase(),
            iconType: 'code',
            color: '#64748b',
            bgLight: '#f1f5f9',
            bgDark: '#1e293b'
        };
    }
    return {
        key: 'text',
        name: 'Plain Text',
        iconType: 'file',
        color: '#64748b',
        bgLight: '#f1f5f9',
        bgDark: '#1e293b'
    };
}

// Built-in PowerShell syntax highlighter fallback
function highlightPowerShellFallback(rawCode) {
    const lines = rawCode.split('\n');
    return lines.map(line => {
        let esc = escapeHtml(line);
        if (/^\s*#/.test(line)) {
            return `<span class='hljs-comment'>${esc}</span>`;
        }
        esc = esc.replace(/(&quot;.*?&quot;|&#39;.*?&#39;)/g, `<span class='hljs-string'>$1</span>`);
        esc = esc.replace(/(\$[a-zA-Z0-9_:]+)/g, `<span class='hljs-variable'>$1</span>`);
        esc = esc.replace(/\b(function|param|if|else|elseif|switch|foreach|for|while|try|catch|finally|return|break|continue|throw)\b/gi, `<span class='hljs-keyword'>$1</span>`);
        esc = esc.replace(/\b(Get|Set|New|Remove|Write|Start|Stop|Restart|Test|Find|Install|Update|Select|Where|Sort|Group|Measure|Out|Export|Import)-[a-zA-Z0-9]+\b/g, `<span class='hljs-built_in'>$&</span>`);
        return esc;
    }).join('\n');
}

// Table-based Zero-Misalignment Code Formatter
function buildCodeTableHtml(rawCode, highlightedHtml, isDiff) {
    const rawLines = (highlightedHtml || '').split('\n');
    if (rawLines.length > 1 && rawLines[rawLines.length - 1] === '') {
        rawLines.pop();
    }
    const lineCount = Math.max(1, rawLines.length);
    const gutterWidth = lineCount >= 10000 ? 76 : (lineCount >= 1000 ? 66 : (lineCount >= 100 ? 56 : 48));
    let openTags = [];
    let rowsHtml = '';

    for (let i = 0; i < lineCount; i++) {
        const line = rawLines[i] !== undefined ? rawLines[i] : '';
        const prefix = openTags.join('');

        const tagRegex = /<\/?span[^>]*>/gi;
        let match;
        while ((match = tagRegex.exec(line)) !== null) {
            const t = match[0];
            if (t.startsWith('</')) {
                openTags.pop();
            } else {
                openTags.push(t);
            }
        }

        const suffix = openTags.map(() => '</span>').join('');
        const lineContent = line ? (prefix + line + suffix) : '&nbsp;';
        const lineNum = i + 1;

        let diffTrClass = '';
        if (isDiff) {
            const textContent = line.replace(/<[^>]+>/g, '').trim();
            if (textContent.startsWith('+') && !textContent.startsWith('+++')) {
                diffTrClass = ' diff-add-tr';
            } else if (textContent.startsWith('-') && !textContent.startsWith('---')) {
                diffTrClass = ' diff-del-tr';
            } else if (textContent.startsWith('@@')) {
                diffTrClass = ' diff-meta-tr';
            }
        }

        rowsHtml += `<tr class='code-tr${diffTrClass}'><td class='code-gutter' data-line='${lineNum}'>${lineNum}</td><td class='code-line'><code>${lineContent}</code></td></tr>`;
    }

    return {
        tableHtml: `<table class='code-table'><colgroup><col style='width:${gutterWidth}px;min-width:${gutterWidth}px;max-width:${gutterWidth}px;'><col></colgroup><tbody>${rowsHtml}</tbody></table>`,
        lineCount: lineCount,
        gutterWidth: gutterWidth
    };
}

// 自动消除代码块公共缩进 (Dedent)，精准保留内部相对缩进层次
function dedentCode(text) {
    if (!text) return '';
    const lines = text.split('\n');
    let commonPrefix = null;
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.trim().length === 0) continue;
        const match = line.match(/^[ \t]+/);
        const prefix = match ? match[0] : '';
        if (commonPrefix === null) {
            commonPrefix = prefix;
        } else {
            let j = 0;
            while (j < commonPrefix.length && j < prefix.length && commonPrefix[j] === prefix[j]) {
                j++;
            }
            commonPrefix = commonPrefix.substring(0, j);
            if (commonPrefix.length === 0) break;
        }
    }
    if (commonPrefix && commonPrefix.length > 0) {
        return lines.map(l => l.startsWith(commonPrefix) ? l.substring(commonPrefix.length) : l).join('\n');
    }
    return text;
}

function enhanceCodeBlocks() {
    const isDark = document.body.classList.contains('dark-mode');

    // 若 highlight.js 异步加载完成，为首屏已先渲染好的代码块无感补上语法高亮
    if (window.hljs) {
        document.querySelectorAll('.code-block-wrapper[data-hljs-pending="1"]').forEach(w => {
            w.removeAttribute('data-hljs-pending');
            const rawCode = w.getAttribute('data-raw-code') || '';
            const langKey = w.getAttribute('data-lang-key') || 'text';
            const isDiff = w.classList.contains('is-diff');
            let highlightedHtml = '';
            try {
                const targetLang = (langKey !== 'text' && window.hljs.getLanguage && window.hljs.getLanguage(langKey)) ? langKey : undefined;
                highlightedHtml = targetLang
                    ? window.hljs.highlight(rawCode, { language: targetLang, ignoreIllegals: true }).value
                    : window.hljs.highlightAuto(rawCode).value;
            } catch (e) {
                highlightedHtml = escapeHtml(rawCode);
            }
            const bodyContainer = w.querySelector('.code-body-container');
            if (bodyContainer) {
                bodyContainer.innerHTML = buildCodeTableHtml(rawCode, highlightedHtml, isDiff).tableHtml;
            }
        });
    }

    document.querySelectorAll('.md-body pre > code, .code-viewer-container pre > code').forEach(codeEl => {
        const pre = codeEl.parentElement;
        if (!pre || (pre.parentElement && pre.parentElement.classList.contains('code-block-wrapper'))) return;

        // Skip Mermaid code blocks to let Mermaid renderer handle them
        if (codeEl.classList.contains('language-mermaid')) return;

        let rawLang = '';
        for (const cls of codeEl.classList) {
            if (cls.startsWith('language-')) {
                rawLang = cls.replace('language-', '');
                break;
            }
        }

        const info = getLanguageInfo(rawLang);
        const rawCode = dedentCode(codeEl.textContent || '');

        // Syntax Highlighting
        let highlightedHtml = '';
        if (info.isDiff) {
            highlightedHtml = escapeHtml(rawCode);
        } else if (info.key === 'powershell') {
            if (window.hljs && window.hljs.getLanguage && window.hljs.getLanguage('powershell')) {
                try {
                    highlightedHtml = window.hljs.highlight(rawCode, { language: 'powershell', ignoreIllegals: true }).value;
                } catch(e) {
                    highlightedHtml = highlightPowerShellFallback(rawCode);
                }
            } else {
                highlightedHtml = highlightPowerShellFallback(rawCode);
            }
        } else if (info.key === 'text') {
            highlightedHtml = escapeHtml(rawCode);
        } else if (window.hljs) {
            try {
                const targetLang = (info.key !== 'text' && window.hljs.getLanguage && window.hljs.getLanguage(info.key)) ? info.key : undefined;
                if (targetLang) {
                    highlightedHtml = window.hljs.highlight(rawCode, { language: targetLang, ignoreIllegals: true }).value;
                } else {
                    window.hljs.highlightElement(codeEl);
                    highlightedHtml = codeEl.innerHTML;
                }
            } catch(e) {
                highlightedHtml = escapeHtml(rawCode);
            }
        } else {
            highlightedHtml = escapeHtml(rawCode);
        }

        const tableRes = buildCodeTableHtml(rawCode, highlightedHtml, info.isDiff);
        const lineCount = tableRes.lineCount;

        const wrapper = document.createElement('div');
        wrapper.className = 'code-block-wrapper' + (info.isTerminal ? ' is-terminal' : '') + (info.isDiff ? ' is-diff' : '');
        wrapper.style.setProperty('--block-accent', info.color);
        wrapper.style.setProperty('--code-gutter-width', tableRes.gutterWidth + 'px');
        wrapper.setAttribute('data-raw-code', rawCode);
        wrapper.setAttribute('data-lang-key', info.key || 'text');
        if (!window.hljs) wrapper.setAttribute('data-hljs-pending', '1');

        const accentBar = document.createElement('div');
        accentBar.className = 'code-accent-bar';

        const header = document.createElement('div');
        header.className = 'code-block-header';

        const badgeBg = isDark ? info.bgDark : info.bgLight;
        const badgeBorder = info.color + '40';

        const iconSvg = LANG_ICONS[info.iconType] || LANG_ICONS.code;
        const headerLeft = `
            <div class='code-header-left'>
                <div class='mac-dots' aria-hidden='true'>
                    <span class='mac-dot dot-red'></span>
                    <span class='mac-dot dot-yellow'></span>
                    <span class='mac-dot dot-green'></span>
                </div>
                <span class='lang-badge' style='background:${badgeBg}; color:${info.color}; border-color:${badgeBorder};'>
                    <span class='lang-icon'>${iconSvg}</span>
                    <span class='lang-name'>${escapeHtml(info.name)}</span>
                </span>
            </div>`;

        const collapseBtn = lineCount >= 8 ? `<button class='code-action-btn code-collapse-btn' onclick='toggleCodeBlock(this)'>收起 ▴</button>` : '';
        const wrapBtn = `<button class='code-action-btn code-wrap-btn' onclick='toggleCodeWrap(this)' title='切换自动换行'><svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><path d='M3 6h18M3 12h15a3 3 0 1 1 0 6h-4M14 15l-3 3 3 3'/></svg></button>`;
        const indentBtn = `<button class='code-action-btn code-indent-btn' onclick='cycleCodeIndent(this)' title='切换缩进宽度 (2 / 4 空格)'><span class='tab-size-label'>4空格</span></button>`;
        const fmtBtn = info.key === 'json' ? `<button class='code-action-btn code-fmt-btn' onclick='formatBlockCode(this)' title='美化并复制 JSON'>美化</button>` : '';

        const headerRight = `
            <div class='code-header-right'>
                <span class='code-meta-lines'>${lineCount} 行</span>
                ${wrapBtn}
                ${indentBtn}
                ${fmtBtn}
                ${collapseBtn}
                <button class='code-copy-btn' onclick='copyBlockCode(this)'>
                    <svg width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><rect x='9' y='9' width='13' height='13' rx='2'></rect><path d='M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1'></path></svg>
                    <span>复制</span>
                </button>
            </div>`;

        header.innerHTML = headerLeft + headerRight;

        const bodyContainer = document.createElement('div');
        bodyContainer.className = 'code-body-container';
        bodyContainer.innerHTML = tableRes.tableHtml;

        if (pre.id) {
            wrapper.id = pre.id;
        } else {
            const innerPragma = pre.querySelector('[id^="pragma-line-"]');
            if (innerPragma && innerPragma.id) wrapper.id = innerPragma.id;
        }
        pre.parentNode.insertBefore(wrapper, pre);
        wrapper.appendChild(accentBar);
        wrapper.appendChild(header);
        wrapper.appendChild(bodyContainer);
        pre.remove();
    });

    // Inline Code Click-To-Copy
    document.querySelectorAll('.md-body code').forEach(codeEl => {
        if (codeEl.closest('.code-block-wrapper') || codeEl.closest('.code-table') || (codeEl.parentElement && codeEl.parentElement.tagName.toLowerCase() === 'pre')) return;
        if (codeEl.classList.contains('inline-code-pill')) return;

        codeEl.classList.add('inline-code-pill');
        codeEl.title = '点击复制此代码';
        codeEl.addEventListener('click', () => {
            copyTextToClipboard(codeEl.textContent);
        });
    });
}

window.toggleCodeWrap = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    if (!wrapper) return;
    wrapper.classList.toggle('is-wrapped');
    const isWrapped = wrapper.classList.contains('is-wrapped');
    btn.classList.toggle('active', isWrapped);
};

window.cycleCodeIndent = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    if (!wrapper) return;
    const currentTab = parseInt(wrapper.style.getPropertyValue('--code-tab-size') || '4', 10);
    const nextTab = currentTab === 4 ? 2 : 4;
    wrapper.style.setProperty('--code-tab-size', nextTab);
    const textSpan = btn.querySelector('.tab-size-label');
    if (textSpan) textSpan.textContent = nextTab + '空格';
    else btn.textContent = nextTab + '空格';
};

window.formatBlockCode = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    if (!wrapper) return;
    const rawCode = wrapper.getAttribute('data-raw-code') || '';
    try {
        const parsed = JSON.parse(rawCode);
        const formatted = JSON.stringify(parsed, null, 2);
        copyTextToClipboard(formatted, '已格式化并复制 JSON');
    } catch(e) {
        showToast('非标准 JSON 无法解析');
    }
};

window.toggleCodeBlock = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    if (!wrapper) return;
    const body = wrapper.querySelector('.code-body-container');
    if (!body) return;
    if (body.classList.contains('collapsed')) {
        body.classList.remove('collapsed');
        btn.textContent = '收起 ▴';
    } else {
        body.classList.add('collapsed');
        btn.textContent = '展开 ▾';
    }
};

window.copyBlockCode = function(btn) {
    const wrapper = btn.closest('.code-block-wrapper');
    if (!wrapper) return;
    const rawCode = wrapper.getAttribute('data-raw-code');
    let textToCopy = rawCode;
    if (textToCopy === null || textToCopy === undefined) {
        const pre = wrapper.querySelector('pre');
        textToCopy = pre ? pre.textContent : '';
    }
    copyTextToClipboard(textToCopy);
    btn.classList.add('copied');
    const span = btn.querySelector('span');
    if (span) span.textContent = '已复制!';
    setTimeout(() => {
        btn.classList.remove('copied');
        if (span) span.textContent = '复制';
    }, 1800);
};

function enhanceTaskLists() {
    const container = document.getElementById('md-container');
    if (!container) return;
    const checkboxes = container.querySelectorAll('li input[type=\x27checkbox\x27], .task-list-item input[type=\x27checkbox\x27]');
    checkboxes.forEach((chk, idx) => {
        chk.removeAttribute('disabled');
        chk.style.cursor = 'pointer';
        chk.onchange = function() {
            toggleMarkdownTaskItem(chk, idx);
        };
    });
}

function toggleMarkdownTaskItem(chk, taskIdx) {
    let raw = window.__RAW_DOC_CONTENT__ || '';
    const regex = /^(\s*[-*+]\s+\[)([ xX])(\]\s+)/gm;
    let match;
    let currentIdx = 0;
    let targetMatch = null;
    while ((match = regex.exec(raw)) !== null) {
        if (currentIdx === taskIdx) {
            targetMatch = match;
            break;
        }
        currentIdx++;
    }
    if (targetMatch) {
        const replaceChar = chk.checked ? 'x' : ' ';
        const start = targetMatch.index + targetMatch[1].length;
        const newRaw = raw.substring(0, start) + replaceChar + raw.substring(start + 1);
        window.__RAW_DOC_CONTENT__ = newRaw;
        window.omniTriggerChange(newRaw, true);
        showToast(chk.checked ? '已勾选任务项并同步' : '已取消勾选任务项并同步');
    }
}

function enhanceMarkdownAlerts() {
    const container = document.getElementById('md-container');
    if (!container) return;
    const ALERT_TYPES = {
        'note':      { name: 'Note',      svg: '<svg viewBox=\x270 0 16 16\x27 width=\x2716\x27 height=\x2716\x27><path d=\x27M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z\x27></path></svg>' },
        'tip':       { name: 'Tip',       svg: '<svg viewBox=\x270 0 16 16\x27 width=\x2716\x27 height=\x2716\x27><path d=\x27M8 1.5c-2.363 0-4 1.69-4 3.75 0 .761.22 1.5.591 2.05-.138.2-.24.444-.24.7 0 .55.45 1 1 1h5.3c.55 0 1-.45 1-1 0-.256-.102-.5-.24-.7.371-.55.59-1.289.59-2.05 0-2.06-1.637-3.75-4-3.75ZM6 11.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Zm.75 2.25a.75.75 0 0 0 0 1.5h1.5a.75.75 0 0 0 0-1.5h-1.5Z\x27></path></svg>' },
        'important': { name: 'Important', svg: '<svg viewBox=\x270 0 16 16\x27 width=\x2716\x27 height=\x2716\x27><path d=\x27M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2.5a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z\x27></path></svg>' },
        'warning':   { name: 'Warning',   svg: '<svg viewBox=\x270 0 16 16\x27 width=\x2716\x27 height=\x2716\x27><path d=\x27M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z\x27></path></svg>' },
        'caution':   { name: 'Caution',   svg: '<svg viewBox=\x270 0 16 16\x27 width=\x2716\x27 height=\x2716\x27><path d=\x27M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z\x27></path></svg>' }
    };

    // Fallback for regular blockquotes starting with [!TYPE]
    container.querySelectorAll('blockquote').forEach(bq => {
        const firstP = bq.querySelector('p') || bq;
        if (!firstP) return;
        const match = firstP.textContent.trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i);
        if (match) {
            const type = match[1].toLowerCase();
            const conf = ALERT_TYPES[type] || ALERT_TYPES['note'];
            const alertDiv = document.createElement('div');
            alertDiv.className = 'markdown-alert markdown-alert-' + type;
            const titleP = document.createElement('p');
            titleP.className = 'markdown-alert-title';
            titleP.innerHTML = conf.svg + conf.name;
            alertDiv.appendChild(titleP);

            firstP.innerHTML = firstP.innerHTML.replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br\s*\/?>)?/i, '').trim();
            if (!firstP.textContent.trim() && !firstP.children.length) firstP.remove();

            while (bq.firstChild) alertDiv.appendChild(bq.firstChild);
            bq.replaceWith(alertDiv);
        }
    });
}

// ==================== MARKDOWN ANCHOR SMOOTH SCROLL & TOLERANT NAVIGATION ====================
document.addEventListener('click', (e) => {
    const link = e.target.closest('a');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href) return;

    // 1. In-page anchor navigation (e.g. #section or https://local.doc/#section)
    let hash = '';
    if (href.startsWith('#')) {
        hash = href.substring(1);
    } else {
        const hashIdx = href.indexOf('#');
        if (hashIdx >= 0) {
            const urlPart = href.substring(0, hashIdx);
            if (urlPart === '' || urlPart === window.location.href.split('#')[0] || urlPart.indexOf('local.doc') >= 0) {
                hash = href.substring(hashIdx + 1);
            }
        }
    }

    if (hash) {
        e.preventDefault();
        navigateToMarkdownAnchor(hash);
        return;
    }

    // 2. External links: open in system default browser via shell
    if (href.startsWith('http://') || href.startsWith('https://')) {
        if (href.indexOf('local.doc') < 0) {
            e.preventDefault();
            postAct('OPEN_EXTERNAL_URL:' + href);
        }
    }
});

function navigateToMarkdownAnchor(rawHash) {
    if (!rawHash) return;
    const decodedHash = decodeURIComponent(rawHash).trim();

    // Try exact ID match
    let target = document.getElementById(decodedHash) ||
                 document.getElementById(rawHash);
    if (!target && window.CSS && CSS.escape) {
        try {
            target = document.querySelector('[name=\x27' + CSS.escape(decodedHash) + '\x27]') ||
                     document.querySelector('[name=\x27' + CSS.escape(rawHash) + '\x27]');
        } catch(e) {}
    }

    // Fallback 1: case-insensitive ID match
    if (!target) {
        const lowerDecoded = decodedHash.toLowerCase();
        target = Array.from(document.querySelectorAll('[id]')).find(el => el.id && el.id.toLowerCase() === lowerDecoded);
    }

    // Fallback 2: Heading text content fuzzy match
    if (!target) {
        const cleanHash = decodedHash.replace(/^[0-9\.\-\s]+/, '').replace(/[\-\s]+/g, '').toLowerCase();
        const headings = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'));
        target = headings.find(h => {
            const hClean = h.textContent.replace(/^[0-9\.\-\s]+/, '').replace(/[\-\s]+/g, '').toLowerCase();
            return hClean === cleanHash || (cleanHash.length > 2 && (hClean.indexOf(cleanHash) >= 0 || cleanHash.indexOf(hClean) >= 0));
        });
    }

    if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.classList.remove('anchor-target-highlight');
        void target.offsetWidth;
        target.classList.add('anchor-target-highlight');
        setTimeout(() => { target.classList.remove('anchor-target-highlight'); }, 2000);
    }
}

window.renderMathBlocks = function() {
    if (typeof katex === 'undefined') return;

    // 1. 支持 ```math, ```katex, ```latex 围栏代码块自动转换为独立公式容器
    document.querySelectorAll('pre > code.language-math, pre > code.language-katex, pre > code.language-latex').forEach(c => {
        if (c.getAttribute('data-math-converted')) return;
        c.setAttribute('data-math-converted', 'true');
        const d = document.createElement('div');
        d.className = 'math';
        d.textContent = '\\[\n' + c.textContent.trim() + '\n\\]';
        const w = c.closest('.code-block-wrapper') || c.parentElement;
        w.replaceWith(d);
    });

    // 2. 遍历渲染页面中的所有数学公式容器
    document.querySelectorAll('.math').forEach(n => {
        if (n.getAttribute('data-katex-rendered')) return;
        let tex = n.textContent.trim();
        const isBlk = n.tagName.toLowerCase() === 'div' || tex.startsWith('\\[');
        if (tex.startsWith('\\[') && tex.endsWith('\\]')) {
            tex = tex.slice(2, -2).trim();
        } else if (tex.startsWith('\\(') && tex.endsWith('\\)')) {
            tex = tex.slice(2, -2).trim();
        } else if (tex.startsWith('\\(') || tex.startsWith('\\[')) {
            tex = tex.slice(2, -2).trim();
        }
        try {
            katex.render(tex, n, {
                displayMode: isBlk,
                throwOnError: false,
                strict: false,
                trust: true
            });
            n.setAttribute('data-katex-rendered', 'true');
        } catch(e) {}
    });
};

// ==================== 全功能 Markdown 图片全屏画廊 (OmniGallery / Lightbox) ====================
let omniLightboxState = {
    images: [],
    currentIndex: 0,
    scale: 1.0,
    translateX: 0,
    translateY: 0,
    isDragging: false,
    startX: 0,
    startY: 0,
    toastTimer: null
};

function showLightboxToast(text) {
    const toast = document.getElementById('lb-toast');
    if (!toast) return;
    toast.textContent = text;
    toast.classList.add('show');
    if (omniLightboxState.toastTimer) clearTimeout(omniLightboxState.toastTimer);
    omniLightboxState.toastTimer = setTimeout(() => {
        toast.classList.remove('show');
    }, 1200);
}

function updateLightboxTransform() {
    const img = document.getElementById('lb-main-img');
    const zoomText = document.getElementById('lb-zoom-text');
    if (!img) return;
    const pct = Math.round(omniLightboxState.scale * 100);
    img.style.transform = 'translate(' + omniLightboxState.translateX + 'px, ' + omniLightboxState.translateY + 'px) scale(' + omniLightboxState.scale + ')';
    if (zoomText) zoomText.textContent = pct + '%';
}

window.openImageLightbox = function(target) {
    collectMarkdownImages();
    if (omniLightboxState.images.length === 0) return;

    let index = 0;
    if (typeof target === 'number') {
        index = target;
    } else if (target && target.src) {
        const found = omniLightboxState.images.findIndex(item => item.src === target.src);
        if (found >= 0) index = found;
    } else if (typeof target === 'string') {
        const found = omniLightboxState.images.findIndex(item => item.src === target);
        if (found >= 0) index = found;
    }
    if (index < 0 || index >= omniLightboxState.images.length) index = 0;

    omniLightboxState.currentIndex = index;
    omniLightboxState.scale = 1.0;
    omniLightboxState.translateX = 0;
    omniLightboxState.translateY = 0;

    const modal = document.getElementById('omni-lightbox');
    if (modal) {
        modal.style.display = 'flex';
        renderLightboxCurrent();
        document.addEventListener('keydown', handleLightboxKeydown);
    }
};

window.closeImageLightbox = function() {
    const modal = document.getElementById('omni-lightbox');
    if (modal) {
        modal.style.display = 'none';
        document.removeEventListener('keydown', handleLightboxKeydown);
    }
};

function renderLightboxCurrent() {
    const item = omniLightboxState.images[omniLightboxState.currentIndex];
    if (!item) return;

    const img = document.getElementById('lb-main-img');
    const counter = document.getElementById('lb-counter');
    const title = document.getElementById('lb-title');
    const btnPrev = document.getElementById('lb-nav-prev');
    const btnNext = document.getElementById('lb-nav-next');

    if (img) {
        img.src = item.src;
        img.alt = item.alt || '';
    }
    if (counter) {
        counter.textContent = (omniLightboxState.currentIndex + 1) + ' / ' + omniLightboxState.images.length;
    }
    if (title) {
        title.textContent = item.title || item.alt || '全屏图像预览';
        title.title = title.textContent;
    }

    if (btnPrev) {
        btnPrev.classList.toggle('disabled', omniLightboxState.currentIndex === 0);
    }
    if (btnNext) {
        btnNext.classList.toggle('disabled', omniLightboxState.currentIndex === omniLightboxState.images.length - 1);
    }

    omniLightboxState.scale = 1.0;
    omniLightboxState.translateX = 0;
    omniLightboxState.translateY = 0;
    updateLightboxTransform();
}

window.stepLightboxImage = function(step) {
    const nextIdx = omniLightboxState.currentIndex + step;
    if (nextIdx >= 0 && nextIdx < omniLightboxState.images.length) {
        omniLightboxState.currentIndex = nextIdx;
        renderLightboxCurrent();
    }
};

window.zoomLightboxImage = function(delta) {
    let nextScale = Math.round((omniLightboxState.scale + delta) * 100) / 100;
    if (nextScale < 0.25) nextScale = 0.25;
    if (nextScale > 5.0) nextScale = 5.0;
    omniLightboxState.scale = nextScale;
    updateLightboxTransform();
    showLightboxToast(Math.round(nextScale * 100) + '%');
};

window.resetLightboxZoom = function() {
    omniLightboxState.scale = 1.0;
    omniLightboxState.translateX = 0;
    omniLightboxState.translateY = 0;
    updateLightboxTransform();
    showLightboxToast('自适应 (100%)');
};

window.toggleLightboxOriginalSize = function() {
    const img = document.getElementById('lb-main-img');
    if (!img) return;
    if (omniLightboxState.scale === 1.0) {
        omniLightboxState.scale = 2.0;
        showLightboxToast('放大 (200%)');
    } else {
        omniLightboxState.scale = 1.0;
        omniLightboxState.translateX = 0;
        omniLightboxState.translateY = 0;
        showLightboxToast('自适应 (100%)');
    }
    updateLightboxTransform();
};

window.handleLightboxWheel = function(e) {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    zoomLightboxImage(delta);
};

window.startLightboxDrag = function(e) {
    if (e.target.closest('.lb-header') || e.target.closest('.lb-nav-btn')) return;
    omniLightboxState.isDragging = true;
    omniLightboxState.startX = e.clientX - omniLightboxState.translateX;
    omniLightboxState.startY = e.clientY - omniLightboxState.translateY;

    const stage = document.getElementById('lb-stage');
    if (stage) stage.classList.add('is-dragging');

    const onMouseMove = (ev) => {
        if (!omniLightboxState.isDragging) return;
        omniLightboxState.translateX = ev.clientX - omniLightboxState.startX;
        omniLightboxState.translateY = ev.clientY - omniLightboxState.startY;
        updateLightboxTransform();
    };

    const onMouseUp = () => {
        omniLightboxState.isDragging = false;
        if (stage) stage.classList.remove('is-dragging');
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
};

function handleLightboxKeydown(e) {
    if (e.key === 'Escape') {
        closeImageLightbox();
    } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        stepLightboxImage(-1);
    } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        stepLightboxImage(1);
    } else if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') {
        zoomLightboxImage(0.25);
    } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        zoomLightboxImage(-0.25);
    } else if (e.key === '0' || e.key === ' ' || e.code === 'Numpad0') {
        resetLightboxZoom();
    }
}

function collectMarkdownImages() {
    const list = [];
    document.querySelectorAll('.md-body img').forEach((img, idx) => {
        if (img.closest('.code-block-wrapper') || img.closest('.code-table') || img.classList.contains('lb-main-img')) return;
        // 排除带超链接的图片，保持原生超链接直达
        if (img.closest('a')) return;

        let title = img.getAttribute('alt') || '';
        const fig = img.closest('figure');
        if (fig) {
            const cap = fig.querySelector('figcaption');
            if (cap) title = cap.textContent || title;
        }
        img.setAttribute('data-lb-index', list.length);
        list.push({
            src: img.src,
            alt: img.getAttribute('alt') || '',
            title: title
        });
    });
    omniLightboxState.images = list;
}

function enhanceMarkdownImages() {
    collectMarkdownImages();
    document.querySelectorAll('.md-body img').forEach(img => {
        if (img.closest('.md-img-card') || img.closest('.code-block-wrapper') || img.classList.contains('lb-main-img')) return;

        // 核心保障：如果图片在 <a> 标签内，保持原生超链接交互与跳转，绝不拦截点击，绝不弹灯箱！
        if (img.closest('a')) {
            img.style.cursor = 'pointer';
            return;
        }

        const parent = img.parentElement;
        const wrapper = document.createElement('div');
        wrapper.className = 'md-img-card';

        if (!img.getAttribute('title')) {
            img.setAttribute('title', '点击全屏查看大图 (支持滚轮缩放 / 拖拽平移 / 左右翻页 / ESC 退出)');
        }

        img.addEventListener('click', (e) => {
            if (img.closest('a')) return;
            openImageLightbox(img);
        });

        if (parent) {
            parent.insertBefore(wrapper, img);
            wrapper.appendChild(img);
        }
    });
}

function renderEnhancements() {
    enhanceCodeBlocks();
    enhanceTaskLists();
    enhanceMarkdownAlerts();
    renderMathBlocks();
    enhanceMarkdownImages();
    if (typeof mermaid !== 'undefined') {
        try {
            mermaid.initialize({
                startOnLoad: false,
                securityLevel: 'loose',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Microsoft YaHei", "PingFang SC", sans-serif',
                flowchart: { padding: 18, htmlLabels: true }
            });
            document.querySelectorAll('pre > code.language-mermaid').forEach(c => {
                const d = document.createElement('div'); d.className = 'mermaid'; d.textContent = c.textContent;
                const w = c.closest('.code-block-wrapper') || c.parentElement;
                w.replaceWith(d);
            });
            mermaid.run();
        } catch(e) {}
    }
}

// ==================== SVG VIEW LOGIC (支持交互缩放、平移与格式转换) ====================
let svgScale = 1, svgPanX = 0, svgPanY = 0;
let svgPanning = false, svgStartX = 0, svgStartY = 0;
let svgBgColor = 'none'; // 'none', '#ffffff', or any hex
let svgBgName = '不显示';
let svgNaturalWidth = 0, svgNaturalHeight = 0;

function applySvgTransform() {
    const canvas = document.getElementById('svg-canvas');
    if (canvas) {
        const px = Math.round(svgPanX);
        const py = Math.round(svgPanY);
        canvas.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${svgScale})`;
    }
    const zoomTag = document.getElementById('svg-zoom-tag');
    if (zoomTag) zoomTag.textContent = Math.round(svgScale * 100) + '%';
}

window.zoomSvg = function(factor) {
    svgScale = Math.min(10, Math.max(0.1, svgScale * factor));
    applySvgTransform();
};

window.resetSvgZoom = function() {
    svgScale = 1; svgPanX = 0; svgPanY = 0;
    applySvgTransform();
};

function calcSvgInitialScale() {
    const vp = document.getElementById('svg-viewport');
    if (!vp || svgNaturalWidth <= 0 || svgNaturalHeight <= 0) return 1.0;
    const padX = 40;
    const padY = 40;
    const availW = Math.max(100, vp.clientWidth - padX);
    const availH = Math.max(100, vp.clientHeight - padY);
    const scaleX = availW / svgNaturalWidth;
    const scaleY = availH / svgNaturalHeight;
    const fitScale = Math.min(scaleX, scaleY);
    const rounded = Math.round(fitScale * 100) / 100;
    return Math.max(0.1, Math.min(5.0, rounded));
}

window.fitSvgToViewport = function() {
    svgScale = calcSvgInitialScale();
    svgPanX = 0; svgPanY = 0;
    applySvgTransform();
};

window.handleSvgWheel = function(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    svgScale = Math.min(10, Math.max(0.1, svgScale * factor));
    applySvgTransform();
};

window.startSvgPan = function(e) {
    if (e.button !== 0) return;
    if (e.target.closest && e.target.closest('.palette-dropdown-wrap')) return;
    svgPanning = true;
    svgStartX = e.clientX - svgPanX;
    svgStartY = e.clientY - svgPanY;
    const vp = document.getElementById('svg-viewport');
    if (vp) vp.style.cursor = 'grabbing';
    const canvas = document.getElementById('svg-canvas');
    if (canvas) canvas.classList.add('is-panning');
};

window.toggleSvgBg = function() {
    window.togglePalettePopover('svg');
};

window.copySvgDataUri = function() {
    const svg = window.__RAW_SVG__ || '';
    if (!svg) { showToast('无可用 SVG 数据'); return; }
    try {
        const encoded = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
        copyTextToClipboard(encoded);
        showToast('已复制 SVG Data URI');
    } catch(e) {
        showToast('复制 Data URI 失败: ' + e.message);
    }
};

window.exportSvgAsPng = function() {
    let svg = window.__RAW_SVG__ || '';
    if (!svg) { showToast('无可用 SVG 数据'); return; }
    if (!svg.includes('xmlns=')) {
        svg = svg.replace('<svg ', '<svg xmlns=\'http://www.w3.org/2000/svg\' ');
    }
    const img = new Image();
    const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    img.onload = function() {
        const canvas = document.createElement('canvas');
        const naturalW = svgNaturalWidth > 0 ? svgNaturalWidth : (img.naturalWidth || img.width || 800);
        const naturalH = svgNaturalHeight > 0 ? svgNaturalHeight : (img.naturalHeight || img.height || 600);
        const scaleFactor = 2; // 2x Retina 超清导出
        canvas.width = Math.round(naturalW * scaleFactor);
        canvas.height = Math.round(naturalH * scaleFactor);
        const ctx = canvas.getContext('2d');
        ctx.scale(scaleFactor, scaleFactor);
        if (svgBgColor === 'none') {
            ctx.clearRect(0, 0, naturalW, naturalH);
        } else {
            ctx.fillStyle = svgBgColor;
            ctx.fillRect(0, 0, naturalW, naturalH);
        }
        ctx.drawImage(img, 0, 0, naturalW, naturalH);
        URL.revokeObjectURL(url);

        const base64Data = canvas.toDataURL('image/png');
        if (window.chrome && window.chrome.webview) {
            window.chrome.webview.postMessage('EXPORT_IMAGE:' + JSON.stringify({ filename: 'vector_export.png', data: base64Data }));
        } else {
            const a = document.createElement('a');
            a.download = 'vector_export.png';
            a.href = base64Data;
            a.click();
            showToast('已导出 2x 超清 PNG 图片');
        }
    };
    img.onerror = function() {
        URL.revokeObjectURL(url);
        showToast('导出图片失败，请检查 SVG 语法');
    };
    img.src = url;
};

let svgResizeTimer = null;
window.addEventListener('resize', () => {
    if (window.__DOC_FORMAT__ === 'svg') {
        if (svgResizeTimer) clearTimeout(svgResizeTimer);
        svgResizeTimer = setTimeout(() => {
            if (svgPanX === 0 && svgPanY === 0) {
                window.fitSvgToViewport();
            }
        }, 100);
    }
});

function initSvgView(preserveView) {
    const canvas = document.getElementById('svg-canvas');
    if (!canvas) return;
    const svgEl = canvas.querySelector('svg');
    const dimTag = document.getElementById('svg-dim-tag');
    if (svgEl) {
        let w = 0, h = 0;
        const vb = svgEl.viewBox ? svgEl.viewBox.baseVal : null;
        if (vb && vb.width > 0 && vb.height > 0) {
            w = vb.width;
            h = vb.height;
        } else {
            const vbAttr = svgEl.getAttribute('viewBox');
            if (vbAttr) {
                const p = vbAttr.trim().split(/[\s,]+/).map(Number);
                if (p.length === 4) { w = p[2]; h = p[3]; }
            }
        }
        if (w <= 0 || h <= 0) {
            w = parseFloat(svgEl.getAttribute('width')) || 0;
            h = parseFloat(svgEl.getAttribute('height')) || 0;
        }
        if (w <= 0 || h <= 0) {
            try {
                const bbox = svgEl.getBBox();
                w = bbox.width;
                h = bbox.height;
            } catch(e){}
        }
        if (w > 0 && h > 0) {
            svgNaturalWidth = w;
            svgNaturalHeight = h;
            if (dimTag) dimTag.textContent = `尺寸: ${Math.round(w)} × ${Math.round(h)}`;
        } else if (dimTag) {
            dimTag.textContent = '尺寸: 自适应';
        }
        if (!preserveView) {
            window.fitSvgToViewport();
        } else {
            applySvgTransform();
        }
    }
}

// ==================== YAML VIEW LOGIC (复用 JSON 树状折叠与转换) ====================
function parseYamlFallback(yaml) {
    const lines = (yaml || '').split('\n');
    const obj = {};
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const idx = trimmed.indexOf(':');
        if (idx > 0) {
            const k = trimmed.substring(0, idx).trim();
            const v = trimmed.substring(idx + 1).trim();
            if (v === 'true') obj[k] = true;
            else if (v === 'false') obj[k] = false;
            else if (v === 'null' || v === '~') obj[k] = null;
            else if (!isNaN(Number(v)) && v !== '') obj[k] = Number(v);
            else obj[k] = v.replace(/^['"]|['"]$/g, '');
        }
    }
    return obj;
}

function initYamlView() {
    const root = document.getElementById('yaml-root');
    if (!root || window.__RAW_YAML__ === undefined) return;
    try {
        let parsed = null;
        if (window.jsyaml && window.jsyaml.load) {
            parsed = window.jsyaml.load(window.__RAW_YAML__);
        } else {
            parsed = parseYamlFallback(window.__RAW_YAML__);
        }
        window.__PARSED_JSON__ = parsed;
        root.innerHTML = buildJsonTreeHtml(parsed, undefined, false, []);
        updateJsonNodeCount();
    } catch (err) {
        root.innerHTML = `<div class='json-err'><strong>YAML 语法解析错误：</strong><br/>${escapeHtml(err.message)}</div>`;
    }
}

window.copyFormattedYamlJson = function() {
    if (window.__RAW_YAML__ === undefined) return;
    try {
        const parsed = window.jsyaml ? window.jsyaml.load(window.__RAW_YAML__) : parseYamlFallback(window.__RAW_YAML__);
        copyTextToClipboard(JSON.stringify(parsed, null, 2));
        showToast('已复制解析后的 JSON');
    } catch(e) {
        showToast('YAML 解析失败，无法转换: ' + e.message);
    }
};

window.beautifyYaml = function() {
    if (!window.__RAW_YAML__) return;
    try {
        if (window.jsyaml && window.jsyaml.load && window.jsyaml.dump) {
            const parsed = window.jsyaml.load(window.__RAW_YAML__);
            const dumped = window.jsyaml.dump(parsed, { indent: 2, lineWidth: -1 });
            postAct('UPDATE_BUFFER:' + dumped);
            showToast('已美化 YAML 缩进并同步至文档');
        } else {
            showToast('YAML 解析引擎初始化中，请稍候');
        }
    } catch(e) {
        showToast('YAML 语法错误，美化失败: ' + e.message);
    }
};

// ==================== MERMAID VIEW LOGIC (时序图/流程图高精渲染与调色盘) ====================
let mmScale = 1, mmPanX = 0, mmPanY = 0;
let mmPanning = false, mmStartX = 0, mmStartY = 0;
let mmBgColor = '#ffffff'; // 'none', '#ffffff', or any hex
let mmBgName = '白色';
let mmNaturalWidth = 0, mmNaturalHeight = 0;

function isDarkColor(colorStr) {
    if (!colorStr || colorStr === 'none') {
        return document.body.classList.contains('dark-mode');
    }
    let r = 255, g = 255, b = 255;
    if (colorStr.startsWith('#')) {
        let hex = colorStr.slice(1);
        if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
        if (hex.length >= 6) {
            r = parseInt(hex.substr(0, 2), 16) || 0;
            g = parseInt(hex.substr(2, 2), 16) || 0;
            b = parseInt(hex.substr(4, 2), 16) || 0;
        }
    }
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    return yiq < 130;
}

function applyMermaidTransform() {
    const canvas = document.getElementById('mermaid-canvas');
    if (canvas) {
        const px = Math.round(mmPanX);
        const py = Math.round(mmPanY);
        canvas.style.transform = `translate(${px}px, ${py}px) scale(${mmScale})`;
    }
    const zoomTag = document.getElementById('mermaid-zoom-tag');
    if (zoomTag) zoomTag.textContent = Math.round(mmScale * 100) + '%';
}

window.zoomMermaid = function(factor) {
    mmScale = Math.min(10, Math.max(0.1, mmScale * factor));
    applyMermaidTransform();
};

window.resetMermaidZoom = function() {
    mmScale = 1; mmPanX = 0; mmPanY = 0;
    applyMermaidTransform();
};

window.fitMermaidToViewport = function() {
    mmScale = calcMermaidInitialScale();
    mmPanX = 0; mmPanY = 0;
    applyMermaidTransform();
};

window.handleMermaidWheel = function(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    mmScale = Math.min(10, Math.max(0.1, mmScale * factor));
    applyMermaidTransform();
};

window.startMermaidPan = function(e) {
    if (e.button !== 0) return;
    if (e.target.closest && e.target.closest('.palette-dropdown-wrap')) return;
    mmPanning = true;
    mmStartX = e.clientX - mmPanX;
    mmStartY = e.clientY - mmPanY;
    const vp = document.getElementById('mermaid-viewport');
    if (vp) vp.style.cursor = 'grabbing';
    const canvas = document.getElementById('mermaid-canvas');
    if (canvas) canvas.classList.add('is-panning');
};

function calcMermaidInitialScale() {
    const vp = document.getElementById('mermaid-viewport');
    if (!vp || mmNaturalWidth <= 0 || mmNaturalHeight <= 0) return 1.0;
    const padX = 40;
    const padY = 40;
    const availW = Math.max(100, vp.clientWidth - padX);
    const availH = Math.max(100, vp.clientHeight - padY);
    const scaleX = availW / mmNaturalWidth;
    const scaleY = availH / mmNaturalHeight;
    const fitScale = Math.min(scaleX, scaleY);
    const rounded = Math.round(fitScale * 100) / 100;
    return Math.max(0.15, Math.min(2.0, rounded));
}

let mmResizeTimer = null;
window.addEventListener('resize', () => {
    if (window.__DOC_FORMAT__ === 'mermaid') {
        if (mmResizeTimer) clearTimeout(mmResizeTimer);
        mmResizeTimer = setTimeout(() => {
            if (mmPanX === 0 && mmPanY === 0) {
                window.fitMermaidToViewport();
            }
        }, 100);
    }
});

// 根治 mmd 模糊与微型显示：重置 SVG 为其真实的原始矢量尺寸，默认以清晰可读比例居中展现
function normalizeMermaidSvg(isInitial) {
    const svg = document.querySelector('#mermaid-canvas svg');
    if (!svg) return false;
    let w = 0, h = 0;
    const vb = svg.viewBox ? svg.viewBox.baseVal : null;
    if (vb && vb.width > 0 && vb.height > 0) {
        w = vb.width;
        h = vb.height;
    } else {
        const vbAttr = svg.getAttribute('viewBox');
        if (vbAttr) {
            const p = vbAttr.trim().split(/[\s,]+/).map(Number);
            if (p.length === 4) { w = p[2]; h = p[3]; }
        }
    }
    if (w > 0 && h > 0) {
        mmNaturalWidth = w;
        mmNaturalHeight = h;
        svg.style.width = w + 'px';
        svg.style.height = h + 'px';
        svg.style.minWidth = w + 'px';
        svg.style.minHeight = h + 'px';
        svg.style.maxWidth = 'none';
        svg.style.maxHeight = 'none';
        svg.removeAttribute('width');
        svg.removeAttribute('height');

        if (isInitial) {
            mmScale = calcMermaidInitialScale();
            mmPanX = 0;
            mmPanY = 0;
            applyMermaidTransform();
        } else {
            applyMermaidTransform();
        }

        const canvas = document.getElementById('mermaid-canvas');
        if (canvas) canvas.classList.add('rendered');
        const loader = document.getElementById('mermaid-loading-state');
        if (loader) {
            loader.classList.add('loaded');
            setTimeout(() => { loader.style.display = 'none'; }, 320);
        }
        return true;
    }
    return false;
}

// ==================== UNIFIED COLOR PALETTE LOGIC (SVG & MERMAID 通用调色盘) ====================
window.togglePalettePopover = function(target, e) {
    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
    const pop = document.getElementById(target + '-palette-popover');
    if (!pop) return;
    const isOpen = pop.classList.contains('open');
    window.closeAllPalettePopovers();
    if (!isOpen) pop.classList.add('open');
};

window.closeAllPalettePopovers = function() {
    document.querySelectorAll('.palette-popover.open').forEach(p => p.classList.remove('open'));
};

document.addEventListener('click', (e) => {
    if (!e.target.closest || !e.target.closest('.palette-dropdown-wrap')) {
        window.closeAllPalettePopovers();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        window.closeAllPalettePopovers();
    }
});

window.setCanvasBg = function(target, color, name, shouldClosePopover = false) {
    const vp = document.getElementById(target + '-viewport');
    const ind = document.getElementById(target + '-bg-indicator');
    const txt = document.getElementById(target + '-bg-text');
    const hexInp = document.getElementById(target + '-custom-hex');
    const colInp = document.getElementById(target + '-custom-color');
    if (!vp) return;

    let oldIsDark = false;
    let bgName = name || (color === 'none' ? '不显示' : color.toUpperCase());

    if (target === 'svg') {
        svgBgColor = color;
        svgBgName = bgName;
    } else if (target === 'mermaid') {
        oldIsDark = isDarkColor(mmBgColor);
        mmBgColor = color;
        mmBgName = bgName;
    }

    if (color === 'none') {
        vp.classList.add('bg-none');
        vp.style.removeProperty('background-color');
        vp.style.removeProperty('background-image');
        if (ind) {
            ind.className = 'color-swatch-badge swatch-none';
            ind.style.backgroundColor = '';
        }
    } else {
        vp.classList.remove('bg-none');
        vp.style.setProperty('background-color', color, 'important');
        vp.style.setProperty('background-image', 'none', 'important');
        if (ind) {
            ind.className = 'color-swatch-badge';
            ind.style.backgroundColor = color;
        }
        if (hexInp) hexInp.value = color.toUpperCase();
        if (colInp && color.startsWith('#')) colInp.value = color;
    }

    if (txt) txt.textContent = '背景: ' + bgName;

    // 更新预设 chip 的 active 状态
    document.querySelectorAll('#' + target + '-palette-popover .palette-chip').forEach(chip => {
        const c = chip.getAttribute('data-color');
        if (c && c.toLowerCase() === color.toLowerCase()) {
            chip.classList.add('active');
        } else {
            chip.classList.remove('active');
        }
    });

    SafeStorage.setItem('npp_omniview_' + target + '_bg_color', color);
    SafeStorage.setItem('npp_omniview_' + target + '_bg_name', bgName);

    if (target === 'mermaid') {
        const newIsDark = isDarkColor(color);
        if (oldIsDark !== newIsDark) {
            initMermaidView(false);
        }
    }

    if (shouldClosePopover) {
        window.closeAllPalettePopovers();
        showToast('已切换背景: ' + bgName);
    }
};

window.onCanvasCustomColorInput = function(target, val) {
    const hexInp = document.getElementById(target + '-custom-hex');
    if (hexInp) hexInp.value = val.toUpperCase();
    window.setCanvasBg(target, val, '自定义 (' + val.toUpperCase() + ')', false);
};

window.onCanvasCustomColorChange = function(target, val) {
    window.setCanvasBg(target, val, '自定义 (' + val.toUpperCase() + ')', true);
};

window.onCanvasHexChange = function(target, val) {
    let hex = (val || '').trim();
    if (!hex.startsWith('#')) hex = '#' + hex;
    if (/^#[0-9A-Fa-f]{6}$/.test(hex) || /^#[0-9A-Fa-f]{3}$/.test(hex)) {
        window.setCanvasBg(target, hex, '自定义 (' + hex.toUpperCase() + ')', true);
    } else {
        showToast('请输入有效的 HEX 颜色代码，例如 #FFFFFF');
    }
};

// 向下兼容别名函数 (Mermaid & SVG)
window.toggleMermaidPalette = function(e) { window.togglePalettePopover('mermaid', e); };
window.closeMermaidPalette = function() { window.closeAllPalettePopovers(); };
window.setMermaidBg = function(c, n) { window.setCanvasBg('mermaid', c, n); };
window.onMermaidCustomColorInput = function(v) { window.onCanvasCustomColorInput('mermaid', v); };
window.onMermaidCustomColorChange = function(v) { window.onCanvasCustomColorChange('mermaid', v); };
window.onMermaidHexChange = function(v) { window.onCanvasHexChange('mermaid', v); };

window.toggleSvgPalette = function(e) { window.togglePalettePopover('svg', e); };
window.closeSvgPalette = function() { window.closeAllPalettePopovers(); };
window.setSvgBg = function(c, n) { window.setCanvasBg('svg', c, n); };
window.onSvgCustomColorInput = function(v) { window.onCanvasCustomColorInput('svg', v); };
window.onSvgCustomColorChange = function(v) { window.onCanvasCustomColorChange('svg', v); };
window.onSvgHexChange = function(v) { window.onCanvasHexChange('svg', v); };

function initMermaidView(isInitial = true) {
    const root = document.getElementById('mermaid-root');
    if (!root || !window.__RAW_MERMAID__) return;
    if (typeof mermaid !== 'undefined') {
        try {
            const isDark = isDarkColor(mmBgColor);
            mermaid.initialize({
                startOnLoad: false,
                theme: isDark ? 'dark' : 'default',
                securityLevel: 'loose',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Microsoft YaHei", "PingFang SC", sans-serif',
                flowchart: {
                    padding: 18,
                    htmlLabels: true,
                    useMaxWidth: false
                },
                sequence: {
                    boxMargin: 12,
                    useMaxWidth: false
                }
            });
            root.removeAttribute('data-processed');
            root.textContent = window.__RAW_MERMAID__;
            const p = mermaid.run({ nodes: [root] });
            if (p && typeof p.then === 'function') {
                p.then(() => { normalizeMermaidSvg(isInitial); })
                 .catch(err => {
                     const loader = document.getElementById('mermaid-loading-state');
                     if (loader) loader.style.display = 'none';
                     const canvas = document.getElementById('mermaid-canvas');
                     if (canvas) canvas.classList.add('rendered');
                     root.innerHTML = `<div class='json-err'><strong>Mermaid 语法错误：</strong><br/>${escapeHtml(err.message)}</div>`;
                 });
            } else {
                setTimeout(() => { normalizeMermaidSvg(isInitial); }, 50);
            }
        } catch(e) {
            const loader = document.getElementById('mermaid-loading-state');
            if (loader) loader.style.display = 'none';
            const canvas = document.getElementById('mermaid-canvas');
            if (canvas) canvas.classList.add('rendered');
            root.innerHTML = `<div class='json-err'><strong>Mermaid 语法错误：</strong><br/>${escapeHtml(e.message)}</div>`;
        }
    }
}

window.copyMermaidSvg = function() {
    const svg = document.querySelector('#mermaid-canvas svg');
    if (svg) {
        copyTextToClipboard(svg.outerHTML);
        showToast('已复制 Mermaid 矢量 SVG');
    } else {
        showToast('未检测到生成的矢量图');
    }
};

window.exportMermaidPng = function() {
    const svg = document.querySelector('#mermaid-canvas svg');
    if (!svg) { showToast('未检测到生成的矢量图'); return; }
    
    try {
        // 克隆 SVG 并注入独立渲染所需的命名空间与样式
        const clonedSvg = svg.cloneNode(true);
        if (!clonedSvg.getAttribute('xmlns')) {
            clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }
        if (!clonedSvg.getAttribute('xmlns:xlink')) {
            clonedSvg.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
        }

        // 提取 Mermaid 全局动态样式并嵌入 defs/style
        let styleText = '';
        document.querySelectorAll('style').forEach(st => {
            const text = st.textContent || '';
            if ((st.id && st.id.includes('mermaid')) || text.includes('.node') || text.includes('.cluster')) {
                styleText += text + '\n';
            }
        });
        if (styleText) {
            let defs = clonedSvg.querySelector('defs');
            if (!defs) {
                defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
                clonedSvg.insertBefore(defs, clonedSvg.firstChild);
            }
            const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
            styleEl.setAttribute('type', 'text/css');
            styleEl.textContent = styleText;
            defs.appendChild(styleEl);
        }

        const svgStr = new XMLSerializer().serializeToString(clonedSvg);
        const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);
        const img = new Image();

        img.onload = function() {
            try {
                const canvas = document.createElement('canvas');
                const naturalW = mmNaturalWidth > 0 ? mmNaturalWidth : (clonedSvg.viewBox?.baseVal?.width || img.naturalWidth || img.width || 1200);
                const naturalH = mmNaturalHeight > 0 ? mmNaturalHeight : (clonedSvg.viewBox?.baseVal?.height || img.naturalHeight || img.height || 800);
                const scaleFactor = 2; // 2x Retina 超清导出
                canvas.width = Math.round(naturalW * scaleFactor);
                canvas.height = Math.round(naturalH * scaleFactor);
                const ctx = canvas.getContext('2d');
                ctx.scale(scaleFactor, scaleFactor);

                if (mmBgColor === 'none') {
                    ctx.clearRect(0, 0, naturalW, naturalH);
                } else {
                    ctx.fillStyle = mmBgColor;
                    ctx.fillRect(0, 0, naturalW, naturalH);
                }
                ctx.drawImage(img, 0, 0, naturalW, naturalH);
                URL.revokeObjectURL(url);

                const base64Data = canvas.toDataURL('image/png');
                if (window.chrome && window.chrome.webview) {
                    window.chrome.webview.postMessage('EXPORT_IMAGE:' + JSON.stringify({ filename: 'mermaid_diagram.png', data: base64Data }));
                } else {
                    const a = document.createElement('a');
                    a.download = 'mermaid_diagram.png';
                    a.href = base64Data;
                    a.click();
                    showToast('已导出 2x 超清 PNG 图片');
                }
            } catch(drawErr) {
                URL.revokeObjectURL(url);
                // 若因安全沙箱或 foreignObject 限制无法直接绘入 canvas，优雅降级为复制 SVG
                if (window.copyMermaidSvg) window.copyMermaidSvg();
                showToast('因含富文本节点已转为复制 SVG 矢量代码到剪贴板');
            }
        };

        img.onerror = function() {
            URL.revokeObjectURL(url);
            if (window.copyMermaidSvg) window.copyMermaidSvg();
            showToast('当前图表已自动将超清矢量 SVG 复制到剪贴板');
        };

        img.src = url;
    } catch(ex) {
        if (window.copyMermaidSvg) window.copyMermaidSvg();
        showToast('导出异常，已转为复制矢量 SVG 代码');
    }
};

// ==================== HTML VIEWPORT & RESOLUTION ENGINE ====================
let htmlTargetW = 1920;
let htmlTargetH = 1080;
let htmlResName = '1080p';
let htmlIsMobile = false;
let htmlOrientation = 'landscape';
let htmlAutoFit = true;

function initHtmlView() {
    const iframe = document.getElementById('html-preview-frame');
    if (iframe && window.__RAW_HTML__ !== undefined) {
        iframe.srcdoc = window.__RAW_HTML__;
    }
    try {
        const saved = SafeStorage.getItem('npp_omniview_html_viewport');
        if (saved) {
            const cfg = JSON.parse(saved);
            if (cfg && typeof cfg.w === 'number') {
                htmlTargetW = cfg.w;
                htmlTargetH = cfg.h;
                htmlResName = cfg.name || '1080p';
                htmlIsMobile = !!cfg.isMobile;
                htmlOrientation = cfg.orient || 'landscape';
                if (typeof cfg.autoFit === 'boolean') htmlAutoFit = cfg.autoFit;
            }
        }
    } catch(e) {}
    applyHtmlViewportStyles();
}

window.setHtmlResolution = function(w, h, name, isMobile) {
    if (w === 0 && h === 0) {
        htmlTargetW = 0;
        htmlTargetH = 0;
        htmlResName = '全宽';
        htmlIsMobile = false;
        htmlOrientation = 'landscape';
    } else {
        htmlTargetW = w;
        htmlTargetH = h;
        htmlResName = name || (w + '×' + h);
        htmlIsMobile = !!isMobile;
        if (htmlIsMobile && htmlTargetW > htmlTargetH) {
            const tmp = htmlTargetW; htmlTargetW = htmlTargetH; htmlTargetH = tmp;
            htmlOrientation = 'portrait';
        } else if (!htmlIsMobile && htmlTargetW < htmlTargetH) {
            htmlOrientation = 'portrait';
        } else {
            htmlOrientation = 'landscape';
        }
    }
    saveHtmlViewportPreferences();
    applyHtmlViewportStyles();
    showToast('已切换分辨率: ' + htmlResName);
};

window.toggleHtmlOrientation = function() {
    if (htmlTargetW === 0 && htmlTargetH === 0) {
        showToast('全宽模式无需切换横竖屏');
        return;
    }
    const tmp = htmlTargetW;
    htmlTargetW = htmlTargetH;
    htmlTargetH = tmp;
    htmlOrientation = (htmlOrientation === 'landscape') ? 'portrait' : 'landscape';
    saveHtmlViewportPreferences();
    applyHtmlViewportStyles();
    showToast('已切换为: ' + (htmlOrientation === 'landscape' ? '横屏 Landscape' : '竖屏 Portrait'));
};

window.toggleHtmlAutoFit = function() {
    htmlAutoFit = !htmlAutoFit;
    saveHtmlViewportPreferences();
    applyHtmlViewportStyles();
    showToast(htmlAutoFit ? '已启用等比缩放适应' : '已切换为 1:1 原始物理像素');
};

function saveHtmlViewportPreferences() {
    SafeStorage.setItem('npp_omniview_html_viewport', JSON.stringify({
        w: htmlTargetW,
        h: htmlTargetH,
        name: htmlResName,
        isMobile: htmlIsMobile,
        orient: htmlOrientation,
        autoFit: htmlAutoFit
    }));
}

function applyHtmlViewportStyles() {
    const frame = document.getElementById('html-device-frame');
    const stage = document.getElementById('html-viewport-stage');
    const wrapper = document.getElementById('html-viewport-wrapper');
    const pill = document.getElementById('html-mode-pill');
    const orientPill = document.getElementById('html-orient-pill');
    const dimTag = document.getElementById('html-dim-tag');
    const zoomTag = document.getElementById('html-zoom-tag');
    const selectText = document.getElementById('html-res-select-text');
    const btnFitText = document.getElementById('btn-fit-text');

    if (!frame || !stage || !wrapper) return;

    if (htmlIsMobile) {
        frame.classList.add('is-mobile');
    } else {
        frame.classList.remove('is-mobile');
    }

    if (htmlTargetW === 0 && htmlTargetH === 0) {
        stage.style.width = '100%';
        stage.style.height = '100%';
        stage.style.margin = '0';
        frame.style.position = 'relative';
        frame.style.top = '0';
        frame.style.left = '0';
        frame.style.width = '100%';
        frame.style.height = '100%';
        frame.style.transform = 'none';
        if (pill) pill.textContent = '桌面端全宽沙箱';
        if (orientPill) orientPill.textContent = '自适应 100%';
        if (dimTag) dimTag.textContent = '100% 视口';
        if (zoomTag) zoomTag.textContent = '100%';
        if (selectText) selectText.innerHTML = '桌面全宽 (100%)';
        if (btnFitText) btnFitText.textContent = '等比适应';
        return;
    }

    // 计算等比自适应缩放比例
    let scale = 1;
    if (htmlAutoFit) {
        const availW = Math.max(wrapper.clientWidth - 32, 100);
        const availH = Math.max(wrapper.clientHeight - 32, 100);
        const scaleX = availW / htmlTargetW;
        const scaleY = availH / htmlTargetH;
        scale = Math.min(scaleX, scaleY, 1);
    }

    const scaledW = Math.round(htmlTargetW * scale);
    const scaledH = Math.round(htmlTargetH * scale);

    stage.style.width = scaledW + 'px';
    stage.style.height = scaledH + 'px';

    // 尺寸小于视口时绝对水平垂直居中；超出视口（如1:1原尺寸）时左上贴齐支持完整滚动
    if (scaledW > wrapper.clientWidth || scaledH > wrapper.clientHeight) {
        stage.style.margin = '0 auto';
        if (scaledW > wrapper.clientWidth) stage.style.marginLeft = '0';
        if (scaledH > wrapper.clientHeight) stage.style.marginTop = '0';
    } else {
        stage.style.margin = 'auto';
    }

    frame.style.position = 'absolute';
    frame.style.top = '0';
    frame.style.left = '0';
    frame.style.width = htmlTargetW + 'px';
    frame.style.height = htmlTargetH + 'px';
    frame.style.transformOrigin = '0 0';
    frame.style.transform = (scale < 1) ? 'scale(' + scale.toFixed(4) + ')' : 'none';

    const pct = Math.round(scale * 100);
    if (zoomTag) zoomTag.textContent = pct + '%';
    if (btnFitText) btnFitText.textContent = htmlAutoFit ? '等比适应 (' + pct + '%)' : '1:1 原尺寸';

    const orientLabel = (htmlOrientation === 'landscape') ? '横屏 Landscape' : '竖屏 Portrait';
    if (pill) pill.textContent = htmlResName + ' (' + htmlTargetW + '×' + htmlTargetH + ')';
    if (orientPill) orientPill.textContent = orientLabel;
    if (dimTag) dimTag.textContent = htmlTargetW + ' × ' + htmlTargetH + ' px';
    if (selectText) selectText.innerHTML = htmlResName + ' (' + htmlTargetW + '&times;' + htmlTargetH + ')';
}

let htmlResizeTimer = null;
window.addEventListener('resize', () => {
    if (window.__DOC_FORMAT__ === 'html' && document.getElementById('html-preview-frame')) {
        if (htmlResizeTimer) clearTimeout(htmlResizeTimer);
        htmlResizeTimer = setTimeout(applyHtmlViewportStyles, 60);
    }
});

window.setHtmlViewport = function(mode) {
    if (mode === 'desktop') {
        setHtmlResolution(1920, 1080, '1080p', false);
    } else if (mode === 'tablet') {
        setHtmlResolution(768, 1024, '平板', true);
    } else if (mode === 'mobile') {
        setHtmlResolution(390, 844, '手机', true);
    }
};

window.openHtmlCustomResModal = function() {
    const modal = document.getElementById('html-custom-res-modal');
    const wInput = document.getElementById('html-custom-w-input');
    const hInput = document.getElementById('html-custom-h-input');
    const mobileCb = document.getElementById('html-custom-mobile-cb');
    if (!modal) return;
    if (wInput) wInput.value = htmlTargetW > 0 ? htmlTargetW : 1920;
    if (hInput) hInput.value = htmlTargetH > 0 ? htmlTargetH : 1080;
    if (mobileCb) mobileCb.checked = htmlIsMobile;
    modal.style.display = 'flex';
};

window.closeHtmlCustomResModal = function() {
    const modal = document.getElementById('html-custom-res-modal');
    if (modal) modal.style.display = 'none';
};

window.applyPresetCustomRes = function(w, h, isMobile) {
    const wInput = document.getElementById('html-custom-w-input');
    const hInput = document.getElementById('html-custom-h-input');
    const mobileCb = document.getElementById('html-custom-mobile-cb');
    if (wInput) wInput.value = w;
    if (hInput) hInput.value = h;
    if (mobileCb && isMobile !== undefined) mobileCb.checked = !!isMobile;
};

window.confirmCustomResolution = function() {
    const wInput = document.getElementById('html-custom-w-input');
    const hInput = document.getElementById('html-custom-h-input');
    const mobileCb = document.getElementById('html-custom-mobile-cb');
    let w = parseInt(wInput ? wInput.value : '', 10);
    let h = parseInt(hInput ? hInput.value : '', 10);
    if (isNaN(w) || w < 100 || w > 8000) {
        showToast('请输入有效的宽度 (100 - 8000 px)');
        return;
    }
    if (isNaN(h) || h < 100 || h > 8000) {
        showToast('请输入有效的高度 (100 - 8000 px)');
        return;
    }
    const isMobile = mobileCb ? mobileCb.checked : false;
    setHtmlResolution(w, h, '自定义 ' + w + '×' + h, isMobile);
    closeHtmlCustomResModal();
};

window.reloadHtmlPreview = function() {
    const iframe = document.getElementById('html-preview-frame');
    if (iframe) iframe.srcdoc = window.__RAW_HTML__ || '';
    showToast('已刷新页面');
};

let panRafPending = false;
window.addEventListener('mousemove', (e) => {
    if (svgPanning) {
        svgPanX = e.clientX - svgStartX;
        svgPanY = e.clientY - svgStartY;
    }
    if (mmPanning) {
        mmPanX = e.clientX - mmStartX;
        mmPanY = e.clientY - mmStartY;
    }
    if ((svgPanning || mmPanning) && !panRafPending) {
        panRafPending = true;
        requestAnimationFrame(() => {
            if (svgPanning) applySvgTransform();
            if (mmPanning) applyMermaidTransform();
            panRafPending = false;
        });
    }
});

window.addEventListener('mouseup', () => {
    if (svgPanning) {
        svgPanning = false;
        const vp = document.getElementById('svg-viewport');
        if (vp) vp.style.cursor = 'grab';
        const canvas = document.getElementById('svg-canvas');
        if (canvas) canvas.classList.remove('is-panning');
    }
    if (mmPanning) {
        mmPanning = false;
        const vp = document.getElementById('mermaid-viewport');
        if (vp) vp.style.cursor = 'grab';
        const canvas = document.getElementById('mermaid-canvas');
        if (canvas) canvas.classList.remove('is-panning');
    }
});

// ==================== INCREMENTAL UPDATE APIS ====================
window.updateMarkdownContent = function(newHtml, statusText, rawDoc, newBaseHref) {
    if (newBaseHref) {
        let baseEl = document.querySelector('base');
        if (!baseEl) {
            baseEl = document.createElement('base');
            document.head.prepend(baseEl);
        }
        baseEl.href = newBaseHref;
    }
    if (rawDoc !== undefined) window.__RAW_DOC_CONTENT__ = rawDoc;
    if (window.__isEditing) return;
    const c = document.getElementById('md-container');
    if (c) {
        c.innerHTML = newHtml;
        renderEnhancements();
        if (window.initMarkdownInPlaceEditing) window.initMarkdownInPlaceEditing();
    }
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateJsonContent = function(rawJsonStr, statusText) {
    window.__RAW_JSON__ = rawJsonStr;
    window.__RAW_DOC_CONTENT__ = rawJsonStr;
    if (window.__isEditing) return;
    initJsonView();
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateCsvContent = function(rows, statusText, rawCsv, delim) {
    window.__CSV_ROWS__ = rows;
    if (rawCsv !== undefined) window.__RAW_DOC_CONTENT__ = rawCsv;
    if (delim !== undefined && delim !== null) {
        window.__CSV_DELIM__ = delim;
        const pill = document.getElementById('csv-delim-pill');
        if (pill) {
            let dName = 'CSV (逗号分隔)';
            if (delim === '\t') dName = 'TSV (制表符分隔)';
            else if (delim === ';') dName = 'DSV (分号分隔)';
            else if (delim === '|') dName = 'DSV (竖线分隔)';
            else if (delim !== ',') dName = 'DSV (\'' + delim + '\' 分隔)';
            const valEl = pill.querySelector('.pill-val');
            if (valEl) {
                valEl.textContent = dName;
            } else {
                pill.textContent = dName;
            }
        }
    }
    if (window.__isEditing) return;
    const filterEl = document.getElementById('csv-filter');
    renderCsvGrid(filterEl ? filterEl.value : '');
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateSvgContent = function(svgStr, statusText) {
    window.__RAW_SVG__ = svgStr;
    window.__RAW_DOC_CONTENT__ = svgStr;
    if (window.__isEditing) return;
    const c = document.getElementById('svg-canvas');
    if (c) c.innerHTML = svgStr;
    initSvgView(true);
    if (window.initSvgInPlaceEditing) window.initSvgInPlaceEditing();
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateYamlContent = function(yamlStr, statusText) {
    window.__RAW_YAML__ = yamlStr;
    window.__RAW_DOC_CONTENT__ = yamlStr;
    if (window.__isEditing) return;
    initYamlView();
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateMermaidContent = function(mmStr, statusText) {
    window.__RAW_MERMAID__ = mmStr;
    window.__RAW_DOC_CONTENT__ = mmStr;
    if (window.__isEditing) return;
    const root = document.getElementById('mermaid-root');
    if (root) {
        root.removeAttribute('data-processed');
        root.textContent = mmStr;
        initMermaidView(false);
        if (window.initMermaidInPlaceEditing) window.initMermaidInPlaceEditing();
    }
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateHtmlContent = function(htmlStr, statusText) {
    window.__RAW_HTML__ = htmlStr;
    window.__RAW_DOC_CONTENT__ = htmlStr;
    if (window.__isEditing) return;
    const iframe = document.getElementById('html-preview-frame');
    if (iframe) iframe.srcdoc = htmlStr;
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateXmlContent = function(rawXmlStr, statusText) {
    window.__RAW_XML__ = rawXmlStr;
    window.__RAW_DOC_CONTENT__ = rawXmlStr;
    if (window.__isEditing) return;
    window.__XML_DOC__ = null;
    if (window.__XML_VIEW_MODE__ === 'grid') {
        initXmlGridView();
    } else if (window.__XML_VIEW_MODE__ === 'json') {
        initXmlJsonView();
    } else {
        initXmlView();
    }
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.updateCodeContent = function(rawCodeStr, statusText, lang) {
    window.__RAW_CODE__ = rawCodeStr;
    window.__RAW_DOC_CONTENT__ = rawCodeStr;
    if (lang) window.__CODE_LANG__ = lang;
    if (window.__isEditing) return;

    const linesEl = document.getElementById('code-stat-lines');
    const charsEl = document.getElementById('code-stat-chars');
    const sizeEl = document.getElementById('code-stat-size');
    if (linesEl) linesEl.textContent = (rawCodeStr || '').split('\n').length;
    if (charsEl) charsEl.textContent = (rawCodeStr || '').length;
    if (sizeEl) {
        const kb = Math.round((rawCodeStr || '').length / 1024.0 * 10) / 10;
        sizeEl.textContent = kb > 0 ? kb + ' KB' : (rawCodeStr || '').length + ' B';
    }

    const container = document.getElementById('code-viewer-root');
    if (container && container.style.display !== 'none') {
        const effectiveLang = window.__CODE_LANG__ || 'plaintext';
        const pre = document.createElement('pre');
        const code = document.createElement('code');
        code.className = 'language-' + effectiveLang;
        code.textContent = rawCodeStr;
        pre.appendChild(code);
        container.innerHTML = '';
        container.appendChild(pre);
        renderEnhancements();
    }
    if (statusText) setBadgeStatus(statusText);
    window.finishLoader(statusText);
};

window.copyEntireCode = function() {
    const codeToCopy = window.__RAW_DOC_CONTENT__ || window.__RAW_CODE__ || '';
    copyTextToClipboard(codeToCopy);
};

// ==================== BI-DIRECTIONAL SCROLL SYNCHRONIZATION (双向同步滚动锁定) ====================
window.__SYNC_SCROLL_ENABLED__ = (SafeStorage.getItem('npp_omniview_sync_scroll') !== 'false');

window.toggleSyncScroll = function(force) {
    const nextState = (typeof force === 'boolean') ? force : !window.__SYNC_SCROLL_ENABLED__;
    window.__SYNC_SCROLL_ENABLED__ = nextState;
    SafeStorage.setItem('npp_omniview_sync_scroll', nextState ? 'true' : 'false');

    const btn = document.getElementById('btn-sync-scroll');
    if (btn) {
        if (nextState) {
            btn.classList.add('active');
            btn.title = '双向同步滚动：已开启 (滚动任一侧即自动同步另一侧，点击可暂停)';
            lastSentNppLine = -1;
            if (window.showToast) showToast('已开启双向同步滚动（滚动任一侧即可自动对齐）');
        } else {
            btn.classList.remove('active');
            btn.title = '双向同步滚动：已暂停 (点击重新开启)';
            if (window.showToast) showToast('已暂停双向同步滚动');
        }
    }
};

function initSyncScrollButtonState() {
    const btn = document.getElementById('btn-sync-scroll');
    if (btn) {
        if (window.__SYNC_SCROLL_ENABLED__) {
            btn.classList.add('active');
            btn.title = '双向同步滚动：已开启 (滚动任一侧即自动同步另一侧，点击可暂停)';
        } else {
            btn.classList.remove('active');
            btn.title = '双向同步滚动：已暂停 (点击重新开启)';
        }
    }
}

let isNppDrivenScrolling = false;
let nppScrollTimer = null;
let lastSentNppLine = -1;
let previewScrollThrottle = null;

function getAnchorScrollTop(el) {
    const target = (el.tagName && el.tagName.toLowerCase() === 'a' && el.parentElement) ? el.parentElement : el;
    const rect = target.getBoundingClientRect();
    return rect.top + window.scrollY;
}

// 1. 正向同步：Notepad++ 滚动驱动 -> 预览视口高精度锚点插值定位
window.syncScrollToLine = function(targetLine, totalLines) {
    if (!window.__SYNC_SCROLL_ENABLED__) return;

    isNppDrivenScrolling = true;
    if (nppScrollTimer) clearTimeout(nppScrollTimer);
    nppScrollTimer = setTimeout(() => { isNppDrivenScrolling = false; }, 260);

    if (targetLine <= 0) {
        window.scrollTo({ top: 0, behavior: 'auto' });
        return;
    }

    const md = document.getElementById('md-container');
    if (md) {
        const anchors = Array.from(document.querySelectorAll('[id^=pragma-line-]'));
        if (anchors.length > 0) {
            let prev = null;
            let next = null;

            for (let i = 0; i < anchors.length; i++) {
                const el = anchors[i];
                const lineNum = parseInt(el.id.replace('pragma-line-', ''), 10);
                if (isNaN(lineNum)) continue;

                const topY = getAnchorScrollTop(el);

                if (lineNum <= targetLine) {
                    if (!prev || lineNum >= prev.line) {
                        prev = { line: lineNum, top: topY };
                    }
                }
                if (lineNum >= targetLine) {
                    if (!next || lineNum <= next.line) {
                        next = { line: lineNum, top: topY };
                    }
                }
            }

            // 视口顶栏高度偏移：单层 40px 顶部栏 + 4px 视觉留白
            const topOffset = 44;

            if (prev && next) {
                let targetY;
                if (prev.line === next.line) {
                    targetY = prev.top;
                } else {
                    const ratio = (targetLine - prev.line) / (next.line - prev.line);
                    targetY = prev.top + ratio * (next.top - prev.top);
                }
                window.scrollTo({ top: Math.max(0, targetY - topOffset), behavior: 'auto' });
                return;
            } else if (prev) {
                const maxScrollY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                const remainLines = Math.max(1, (totalLines || prev.line + 1) - prev.line);
                const tailRatio = Math.max(0, Math.min(1, (targetLine - prev.line) / remainLines));
                const baseTop = Math.max(0, prev.top - topOffset);
                const targetY = baseTop + tailRatio * Math.max(0, maxScrollY - baseTop);
                window.scrollTo({ top: targetY, behavior: 'auto' });
                return;
            }
        }
    }

    // 源码模式代码行匹配
    const codeEl = document.querySelector(`.code-gutter[data-line='${targetLine + 1}']`);
    if (codeEl) {
        codeEl.scrollIntoView({ behavior: 'auto', block: 'center' });
        return;
    }

    // 兜底百分比线性映射
    const ratio = Math.max(0, Math.min(1, targetLine / Math.max(1, totalLines)));
    window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) * ratio);
};

// 2. 反向同步：预览视口滚动驱动 -> 计算对应行号并通知 Notepad++ 锁定同一位置
function calculateAndSendNppScroll() {
    if (isNppDrivenScrolling || !window.__SYNC_SCROLL_ENABLED__) return;

    const md = document.getElementById('md-container');
    if (!md) return;

    if (window.scrollY <= 10) {
        if (lastSentNppLine !== 0) {
            lastSentNppLine = 0;
            postAct('SYNC_SCROLL_TO_NPP:0');
        }
        return;
    }

    const currentY = window.scrollY + 44;
    const anchors = Array.from(document.querySelectorAll('[id^=pragma-line-]'));
    if (anchors.length === 0) return;

    let prev = null;
    let next = null;

    for (let i = 0; i < anchors.length; i++) {
        const el = anchors[i];
        const lineNum = parseInt(el.id.replace('pragma-line-', ''), 10);
        if (isNaN(lineNum)) continue;

        const topY = getAnchorScrollTop(el);

        if (topY <= currentY) {
            if (!prev || topY >= prev.top) {
                prev = { line: lineNum, top: topY };
            }
        }
        if (topY >= currentY) {
            if (!next || topY <= next.top) {
                next = { line: lineNum, top: topY };
            }
        }
    }

    let targetDocLine = 0;
    if (prev && next) {
        if (next.top <= prev.top) {
            targetDocLine = prev.line;
        } else {
            const ratio = (currentY - prev.top) / (next.top - prev.top);
            targetDocLine = Math.round(prev.line + ratio * (next.line - prev.line));
        }
    } else if (prev) {
        targetDocLine = prev.line;
    } else if (next) {
        targetDocLine = next.line;
    }

    if (targetDocLine >= 0 && targetDocLine !== lastSentNppLine) {
        lastSentNppLine = targetDocLine;
        postAct('SYNC_SCROLL_TO_NPP:' + targetDocLine);
    }
}

// ==================== AUTO-HIDING FLOATING SCROLLBAR & SCROLL LISTENER ====================
let scrollHideTimer = null;
function triggerScrollbarVisible() {
    document.documentElement.classList.add('scrolling');
    if (scrollHideTimer) clearTimeout(scrollHideTimer);
    scrollHideTimer = setTimeout(() => {
        document.documentElement.classList.remove('scrolling');
    }, 1000);
}

window.addEventListener('scroll', () => {
    triggerScrollbarVisible();

    if (!window.__SYNC_SCROLL_ENABLED__ || isNppDrivenScrolling) return;

    if (previewScrollThrottle) return;
    previewScrollThrottle = setTimeout(() => {
        previewScrollThrottle = null;
        calculateAndSendNppScroll();
    }, 35);
}, { passive: true });

window.addEventListener('mousemove', (e) => {
    if (window.innerWidth - e.clientX <= 35) {
        triggerScrollbarVisible();
    }
}, { passive: true });

// 统一轻量模态弹窗与内联编辑辅助组件
window.omniCloseModal = function(modalId) {
    const el = document.getElementById(modalId);
    if (el) el.style.display = 'none';
};
window.omniMountInlineEditor = function(containerEl, opts) {
    if (!containerEl || containerEl.querySelector('input, textarea')) return null;
    const o = opts || {};
    const useTa = !!o.multiline;
    const editor = document.createElement(useTa ? 'textarea' : 'input');
    if (!useTa) editor.type = 'text';
    editor.className = o.className || (useTa ? 'xml-inline-textarea' : 'xml-inline-input');
    editor.value = o.value == null ? '' : String(o.value);
    editor.spellcheck = false;
    const origHtml = containerEl.innerHTML;
    containerEl.textContent = '';
    containerEl.appendChild(editor);
    editor.focus();
    if (!useTa && o.selectAll !== false) editor.select();
    let done = false;
    const finish = (save) => {
        if (done) return;
        done = true;
        if (!save) { containerEl.innerHTML = origHtml; if (o.onCancel) o.onCancel(); return; }
        const nextVal = editor.value;
        if (o.validate && !o.validate(nextVal)) { containerEl.innerHTML = origHtml; if (o.onCancel) o.onCancel(); return; }
        if (o.onCommit) o.onCommit(nextVal, origHtml);
    };
    editor.__COMMIT__ = () => finish(true);
    editor.__CANCEL__ = () => finish(false);
    editor.addEventListener('keydown', (evt) => {
        if (evt.key === 'Escape') { evt.preventDefault(); finish(false); }
        else if (useTa ? (evt.ctrlKey && evt.key === 'Enter') : (evt.key === 'Enter')) { evt.preventDefault(); finish(true); }
    });
    editor.addEventListener('blur', () => finish(true));
    return editor;
};

// 按当前文档格式按需初始化，避免打开单一格式时跑完所有视图的 init
window.addEventListener('DOMContentLoaded', () => {
    const cls = document.body.classList;
    if (cls.contains('fmt-json')) {
        initJsonView();
    } else if (cls.contains('fmt-xml')) {
        initXmlView();
    } else if (cls.contains('fmt-csv')) {
        renderCsvGrid();
    } else if (cls.contains('fmt-svg')) {
        const savedSvgColor = SafeStorage.getItem('npp_omniview_svg_bg_color');
        const savedSvgName = SafeStorage.getItem('npp_omniview_svg_bg_name');
        setCanvasBg('svg', savedSvgColor !== null ? savedSvgColor : 'none', savedSvgColor !== null ? savedSvgName : '不显示');
        initSvgView();
        if (window.initSvgInPlaceEditing) window.initSvgInPlaceEditing();
    } else if (cls.contains('fmt-yaml')) {
        initYamlView();
    } else if (cls.contains('fmt-mermaid')) {
        const savedMmColor = SafeStorage.getItem('npp_omniview_mermaid_bg_color');
        const savedMmName = SafeStorage.getItem('npp_omniview_mermaid_bg_name');
        if (savedMmColor !== null) {
            setCanvasBg('mermaid', savedMmColor, savedMmName);
        } else {
            const isDark = cls.contains('dark-mode');
            setCanvasBg('mermaid', isDark ? '#121214' : '#ffffff', isDark ? '暗黑' : '白色');
        }
        initMermaidView(true);
        if (window.initMermaidInPlaceEditing) window.initMermaidInPlaceEditing();
    } else if (cls.contains('fmt-html')) {
        initHtmlView();
    } else if (cls.contains('fmt-markdown')) {
        initSyncScrollButtonState();
        if (window.initMarkdownInPlaceEditing) window.initMarkdownInPlaceEditing();
        renderEnhancements();
    } else if (cls.contains('fmt-code')) {
        renderEnhancements();
    }
    window.finishLoader();
});
