// ── i18n: Chinese / English language switcher ──────
const I18N = (() => {
  const STORAGE_KEY = 'app_lang';
  let current = localStorage.getItem(STORAGE_KEY) || 'zh';

  const dict = {
    // ── Top bar ──
    selectVideo:      { zh: '📁 选择本地视频',      en: '📁 Select Video' },
    exportProject:    { zh: '💾 导出工程',            en: '💾 Export Project' },
    importProject:    { zh: '📥 导入工程',            en: '📥 Import Project' },
    exportVideo:      { zh: '🎥 导出视频',            en: '🎥 Export Video' },
    exportVideoProgress: { zh: '⏳ 导出中',           en: '⏳ Exporting' },
    logout:           { zh: '登出',                   en: 'Logout' },

    // ── Video panels ──
    origVideo:        { zh: '原始视频',               en: 'Original' },
    fxPreview:        { zh: '特效预览（实时）',       en: 'FX Preview (Live)' },
    hintDblclick:     { zh: '双击放大 · 拖入视频文件', en: 'Double-click to enlarge · Drop video' },

    // ── Chat sidebar ──
    aiAssistant:      { zh: 'AI 助手',                en: 'AI Assistant' },
    settingsTitle:    { zh: 'DeepSeek API 设置',      en: 'DeepSeek API Settings' },
    settingsSave:     { zh: '保存',                   en: 'Save' },
    settingsCancel:   { zh: '取消',                   en: 'Cancel' },
    loginTitle:       { zh: '欢迎使用视频特效编辑器', en: 'Welcome to Video Effects Editor' },
    loginSub:         { zh: '登录或注册以使用 AI 生成特效', en: 'Login or register for AI-powered effects' },
    loginUsername:    { zh: '用户名',                 en: 'Username' },
    loginPassword:    { zh: '密码',                   en: 'Password' },
    loginBtn:         { zh: '登录',                   en: 'Login' },
    registerBtn:      { zh: '注册',                   en: 'Register' },
    chatPlaceholder:  { zh: '输入消息...',            en: 'Type a message...' },
    settingsTooltip:  { zh: '设置API Key',            en: 'API Key Settings' },
    welcomeMsg:       { zh: '你好！我是视频特效助手。你可以问我关于特效组合的建议，或者让我帮你调整参数。', en: 'Hello! I\'m your video effects assistant. Ask me about effect combinations or parameter tuning.' },
    justNow:          { zh: '刚刚',                   en: 'Just now' },

    // ── Popups ──
    fxPreviewTitle:   { zh: '特效预览',               en: 'FX Preview' },
    closeBtn:         { zh: '关闭',                   en: 'Close' },

    // ── Node search ──
    searchNodes:      { zh: '搜索节点...',            en: 'Search nodes...' },
    noMatch:          { zh: '无匹配节点',             en: 'No matching nodes' },

    // ── Context menu ──
    copyNode:         { zh: '📋 复制节点',            en: '📋 Duplicate Node' },
    disconnectAll:    { zh: '🔌 断开所有连接',        en: '🔌 Disconnect All' },
    deleteNode:       { zh: '🗑️ 删除节点',            en: '🗑️ Delete Node' },
    addPrefix:        { zh: '添加',                   en: 'Add ' },

    // ── Sidebar categories ──
    catBasic:         { zh: '📋 基本节点',            en: '📋 Basic Nodes' },
    catFilter:        { zh: '🎨 CSS 滤镜',            en: '🎨 CSS Filters' },
    catCanvas:        { zh: '🖼️ Canvas 特效',         en: '🖼️ Canvas Effects' },
    catAIGen:         { zh: '🤖 AI 生成',             en: '🤖 AI Generated' },
    catShared:        { zh: '🤝 用户共享',            en: '🤝 Shared' },

    // ── Messages ──
    videoLoaded:      { zh: '已加载视频',             en: 'Loaded video' },
    pleaseDropVideo:  { zh: '请拖入视频文件。',       en: 'Please drop a video file.' },
    projectExported:  { zh: '工程已导出。',           en: 'Project exported.' },
    projectImported:  { zh: '工程已导入。',           en: 'Project imported.' },
    importFailed:     { zh: '导入失败：文件格式不正确。', en: 'Import failed: invalid file format.' },
    noVideo:          { zh: '请先加载视频再导出。',   en: 'Please load a video first.' },
    noWebGL:          { zh: 'WebGL2 不可用，请使用支持 WebGL2 的浏览器。', en: 'WebGL2 not available. Please use a WebGL2-capable browser.' },
    noEncoder:        { zh: '浏览器不支持视频编码，无法导出。', en: 'Browser does not support video encoding.' },
    exportStart:      { zh: '开始导出视频...',        en: 'Starting video export...' },
    exportDone:       { zh: '导出完成！',             en: 'Export complete!' },
  };

  function t(key) {
    const entry = dict[key];
    if (!entry) return key;
    return entry[current] || entry.zh || key;
  }

  function getLang() { return current; }

  function setLang(lang) {
    if (lang !== 'zh' && lang !== 'en') return;
    current = lang;
    localStorage.setItem(STORAGE_KEY, lang);
    applyAll();
  }

  function toggleLang() {
    setLang(current === 'zh' ? 'en' : 'zh');
  }

  // Apply translations to DOM elements with data-i18n attribute
  function applyDOM() {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.dataset.i18n;
      const text = t(key);
      if (el.tagName === 'INPUT' && el.type === 'text') {
        el.placeholder = text;
      } else if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
        // skip value changes for input fields user might be editing
      } else {
        el.textContent = text;
      }
    });
    // Also handle title attributes
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      el.title = t(el.dataset.i18nTitle);
    });
    // Handle placeholder-only elements
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
  }

  function applyAll() {
    applyDOM();
    // Trigger rebuild of dynamic UI
    if (typeof buildSidebar === 'function') buildSidebar();
    if (typeof renderAll === 'function' && typeof nodes !== 'undefined') renderAll();
    if (typeof updateLangSwitcher === 'function') updateLangSwitcher();
  }

  return { t, getLang, setLang, toggleLang, applyDOM, applyAll, dict };
})();

// Convenience global
function t(key) { return I18N.t(key); }
function toggleLang() { I18N.toggleLang(); }
function updateLangSwitcher() {
  const el = document.getElementById('lang-switch');
  if (el) el.textContent = I18N.getLang() === 'zh' ? '🌐 EN' : '🌐 中文';
}
