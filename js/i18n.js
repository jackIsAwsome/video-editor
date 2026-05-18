// ── i18n: Chinese / English language switcher ──────
const I18N = (() => {
  const STORAGE_KEY = 'app_lang';
  let current = localStorage.getItem(STORAGE_KEY) || (navigator.language.startsWith('zh') ? 'zh' : 'en');

  const dict = {
    // ── Top bar ──
    selectVideo:      { zh: '📁 选择本地视频',      en: '📁 Select Video' },
    exportProject:    { zh: '💾 导出工程',            en: '💾 Export Project' },
    importProject:    { zh: '📥 导入工程',            en: '📥 Import Project' },
    newProject:       { zh: '📄 新建工程',            en: '📄 New Project' },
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
    welcomeMsg:       { zh: '你好！我是视频特效助手。你可以问我关于特效组合的建议，或者让我帮你调整参数。如果要修改某个已有特效，请使用@ 并选择对应特效即可。', en: 'Hello! I\'m your video effects assistant. Ask me about effect combinations or parameter tuning. Use @ to select an effect to modify.' },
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

    // ── Messages (simple) ──
    pleaseDropVideo:  { zh: '请拖入视频文件。',       en: 'Please drop a video file.' },
    projectExported:  { zh: '工程已导出',             en: 'Project exported' },
    projectImported:  { zh: '工程已导入',             en: 'Project imported' },
    importFailed:     { zh: '导入失败：文件格式不正确', en: 'Import failed: invalid file format' },
    noVideo:          { zh: '请先加载视频再导出',     en: 'Please load a video first' },
    noWebGL:          { zh: 'WebGL2 不可用，请使用支持 WebGL2 的浏览器', en: 'WebGL2 not available. Please use a WebGL2-capable browser' },
    noEncoder:        { zh: '浏览器不支持视频编码，无法导出', en: 'Browser does not support video encoding' },
    exportStart:      { zh: '开始导出视频...',        en: 'Starting video export...' },
    exportDone:       { zh: '导出完成',               en: 'Export complete' },

    // ── Messages (parameterized) ──
    msgVideoLoadedLocal:  { zh: '已加载本地视频: {name}（{size} MB）。点击视频播放按钮开始播放。', en: 'Loaded local video: {name} ({size} MB). Click play to start.' },
    msgVideoLoaded:       { zh: '已加载视频: {name}（{size} MB）。', en: 'Loaded video: {name} ({size} MB).' },
    msgProjectExported:   { zh: '工程已导出。包含 {nodes} 个节点，{conns} 条连线，{effects} 个生成特效。', en: 'Project exported. {nodes} nodes, {conns} connections, {effects} generated effects.' },
    msgProjectImported:   { zh: '工程已导入。恢复了 {nodes} 个节点，{conns} 条连线。', en: 'Project imported. Restored {nodes} nodes, {conns} connections.' },
    msgExportDone:        { zh: '导出完成！耗时 {sec} 秒，格式 {fmt}', en: 'Export complete! {sec}s, format {fmt}' },
    msgExportStart:       { zh: '开始导出视频...（{dur} 秒）', en: 'Starting video export... ({dur}s)' },
    msgExportProgress:    { zh: '⏳ 导出中 {pct}%', en: '⏳ Exporting {pct}%' },
    msgImportEffects:     { zh: '导入了 {n} 个特效', en: 'Imported {n} effects' },
    msgImportReplaced:    { zh: '替换了 {n} 个', en: 'Replaced {n}' },
    msgImportSkipped:     { zh: '跳过了 {n} 个', en: 'Skipped {n}' },
    msgEffectConflict:    { zh: '工程中的特效「{type}」与已有版本不同，是否替换为工程版本？\n\n选"确定"替换，选"取消"保留当前版本。', en: 'Effect "{type}" in project differs from existing version. Replace with project version?\n\nOK = Replace, Cancel = Keep current.' },
    msgLoginSuccess:      { zh: '登录成功，欢迎 {name}！', en: 'Login successful, welcome {name}!' },
    msgUserExists:        { zh: '用户名已存在，请直接登录。', en: 'Username already exists. Please login.' },
    msgUserNotFound:      { zh: '用户不存在，请先注册。', en: 'User not found. Please register first.' },
    msgWrongPassword:     { zh: '密码错误。', en: 'Wrong password.' },
    msgEmptyFields:       { zh: '请输入用户名和密码。', en: 'Please enter username and password.' },
    msgUserTooShort:      { zh: '用户名至少2个字符。', en: 'Username must be at least 2 characters.' },
    msgPwdTooShort:       { zh: '密码至少4个字符。', en: 'Password must be at least 4 characters.' },
    msgEmptyCreds:        { zh: '用户名和密码不能为空。', en: 'Username and password cannot be empty.' },
    msgApiSaved:          { zh: '✅ API Key 已保存，现在可以使用 DeepSeek 大模型进行真实对话了。', en: '✅ API Key saved. You can now chat with DeepSeek AI.' },
    msgApiCleared:        { zh: 'API Key 已清除，将使用模拟回复。', en: 'API Key cleared. Using simulated replies.' },
    msgNeedLogin:         { zh: '⚠️ 请先登录或注册账号，才能使用 DeepSeek AI 生成特效。\n\n未登录也可以使用左侧边栏的已有特效，或输入"添加模糊"等指令。', en: '⚠️ Please login or register to use DeepSeek AI for generating effects.\n\nYou can still use existing effects from the sidebar without login.' },
    msgNeedLoginShare:    { zh: '请先登录后再共享特效。', en: 'Please login before sharing effects.' },
    msgEffectNotFound:    { zh: '未找到特效「{type}」。', en: 'Effect "{type}" not found.' },
    msgShared:            { zh: '已共享特效「{type}」，其他用户现在可以看到。', en: 'Shared effect "{type}". Other users can now see it.' },
    msgUnshared:          { zh: '已取消共享特效「{type}」。', en: 'Unshared effect "{type}".' },
    msgNotYourShare:      { zh: '你未共享过特效「{type}」。', en: 'You haven\'t shared effect "{type}".' },
    msgDeleteConfirm:     { zh: '确定要删除生成的特效「{type}」吗？这将同时删除所有使用该特效的节点。', en: 'Delete generated effect "{type}"? This will also remove all nodes using it.' },
    msgDeleted:           { zh: '已删除生成的特效「{type}」及所有相关节点。', en: 'Deleted generated effect "{type}" and all related nodes.' },
    msgNewProject:        { zh: '已创建新工程。', en: 'New project created.' },
    undo:                 { zh: '↩ 撤销', en: '↩ Undo' },
    redo:                 { zh: '↪ 重做', en: '↪ Redo' },
    playPause:            { zh: '播放 / 暂停', en: 'Play / Pause' },
    muteUnmute:           { zh: '静音 / 取消静音', en: 'Mute / Unmute' },
    volume:               { zh: '音量', en: 'Volume' },

    // ── Cloud / server ──
    cloudSave:            { zh: '☁️ 云保存', en: '☁️ Cloud Save' },
    cloudLoad:            { zh: '☁️ 云加载', en: '☁️ Cloud Load' },
    cloudManage:          { zh: '📋 云管理', en: '📋 Cloud Manage' },
    cloudManageTitle:     { zh: '云端工程管理', en: 'Cloud Project Management' },
    cloudManageHint:      { zh: '输入序号加载，输入 d+序号 删除（如 d1），输入 0 取消', en: 'Enter number to load, d+number to delete (e.g. d1), 0 to cancel' },
    cloudDeleteConfirm:   { zh: '确定要删除云端工程「{name}」吗？此操作不可撤销。\n\n输入"确定"确认删除。', en: 'Delete cloud project "{name}"? This cannot be undone.\n\nType "OK" to confirm deletion.' },
    cloudDeleted:         { zh: '云端工程「{name}」已删除。', en: 'Cloud project "{name}" deleted.' },
    cloudDeleteFailed:    { zh: '删除失败', en: 'Delete failed' },
    marketplaceTitle:     { zh: '特效市场', en: 'Effect Marketplace' },
    marketplaceSearch:    { zh: '搜索特效...', en: 'Search effects...' },
    marketplaceTooltip:   { zh: '特效市场', en: 'Effect Marketplace' },
    clearChatTooltip:     { zh: '清空AI上下文', en: 'Clear AI Context' },
    msgContextCleared:    { zh: '上下文已清空，现在可以开始新的对话。', en: 'Context cleared. You can start a new conversation.' },
    msgRegisterCloud:     { zh: '注册成功（已同步到云端）', en: 'Registered (synced to cloud)' },
    msgRegisterFailed:    { zh: '注册失败，请稍后再试', en: 'Registration failed, please try again' },
    msgLoginCloud:        { zh: '登录成功（已连接到云端）', en: 'Logged in (connected to cloud)' },
    msgSharedCloud:       { zh: '已上传特效「{type}」到云端市场', en: 'Uploaded effect "{type}" to cloud marketplace' },
    msgShareFailed:       { zh: '云端上传失败', en: 'Cloud upload failed' },
    msgEffectAlreadyHave: { zh: '你已经拥有特效「{type}」', en: 'You already have effect "{type}"' },
    msgEffectDownloaded:  { zh: '已下载特效「{type}」并添加到编辑器', en: 'Downloaded effect "{type}" and added to editor' },
    msgEffectDownloadFailed: { zh: '下载特效失败', en: 'Failed to download effect' },
    msgServerUnavailable: { zh: '服务器不可用，请先启动后端服务', en: 'Server unavailable. Please start the backend service first.' },
    msgNeedLoginCloud:    { zh: '请先登录后再使用云功能', en: 'Please login before using cloud features.' },
    msgCloudSaved:        { zh: '工程「{name}」已保存到云端', en: 'Project "{name}" saved to cloud' },
    msgCloudSaveFailed:   { zh: '云保存失败', en: 'Cloud save failed' },
    msgCloudLoadFailed:   { zh: '云加载失败', en: 'Cloud load failed' },
    msgNoCloudProjects:   { zh: '云端没有保存的工程', en: 'No cloud projects found' },
    msgCloudProjectList:  { zh: '云端工程列表', en: 'Cloud project list' },
    msgCloudLoadPrompt:   { zh: '请输入序号加载工程（取消则不加载）', en: 'Enter number to load (or cancel)' },
    msgCloudSaveName:     { zh: '输入工程名称:', en: 'Enter project name:' },
    msgNeedReLogin:       { zh: '请重新登录以使用云功能（你的登录信息未同步到云端）', en: 'Please re-login to use cloud features (your session is not synced to the cloud)' },
  };

  function t(key, params) {
    const entry = dict[key];
    let text = entry ? (entry[current] || entry.zh || key) : key;
    if (params) {
      Object.keys(params).forEach(k => {
        text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), params[k]);
      });
    }
    return text;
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
function t(key, params) { return I18N.t(key, params); }
function toggleLang() { I18N.toggleLang(); }
function updateLangSwitcher() {
  const el = document.getElementById('lang-switch');
  if (el) el.textContent = I18N.getLang() === 'zh' ? '🌐 EN' : '🌐 中文';
}
