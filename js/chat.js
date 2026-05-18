// ── Chat Sidebar ─────────────────────────────────────

const DEEPSEEK_API_URL = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_MODEL = 'deepseek-v4-pro';

let chatHistory = [];
const effectMemory = [];  // AI remembers generated effects for future modifications

// ── Effect name aliases (Chinese / English → type) ──
const effectAliases = {
  'videosource': 'VideoSource', '视频源': 'VideoSource', '视频': 'VideoSource',
  'output': 'Output', '输出': 'Output',
  'blur': 'Blur', '模糊': 'Blur',
  'brightness': 'Brightness', '亮度': 'Brightness',
  'contrast': 'Contrast', '对比度': 'Contrast',
  'saturation': 'Saturation', '饱和度': 'Saturation',
  'huerotate': 'HueRotate', '色相旋转': 'HueRotate', '色相': 'HueRotate',
  'sepia': 'Sepia', '怀旧': 'Sepia',
  'grayscale': 'Grayscale', '灰度': 'Grayscale',
  'opacity': 'Opacity', '不透明度': 'Opacity',
  'invert': 'Invert', '反相': 'Invert',
  'vignette': 'Vignette', '暗角': 'Vignette',
  'pixelate': 'Pixelate', '像素化': 'Pixelate',
  'sharpen': 'Sharpen', '锐化': 'Sharpen',
  'fliph': 'FlipH', '水平翻转': 'FlipH', '翻转': 'FlipH',
  'grain': 'Grain', '颗粒': 'Grain',
  'chromatic': 'Chromatic', '色差': 'Chromatic',
  'glitch': 'Glitch', '故障': 'Glitch',
  'scanlines': 'Scanlines', '扫描线': 'Scanlines',
  'noisergb': 'NoiseRGB', 'rgb噪点': 'NoiseRGB', '噪点': 'NoiseRGB',
  'rotate': 'Rotate', '旋转': 'Rotate',
  'text3d': 'Text3D', '3d文字': 'Text3D', '立体文字': 'Text3D',
};

const availableTypes = [...new Set(Object.values(effectAliases))];
const typeNameMap = {
  'VideoSource':'视频源','Output':'输出','Blur':'模糊','Brightness':'亮度',
  'Contrast':'对比度','Saturation':'饱和度','HueRotate':'色相旋转','Sepia':'怀旧',
  'Grayscale':'灰度','Opacity':'不透明度','Invert':'反相','Vignette':'暗角',
  'Pixelate':'像素化','Sharpen':'锐化','FlipH':'水平翻转','Grain':'颗粒',
  'Chromatic':'色差','Glitch':'故障','Scanlines':'扫描线','NoiseRGB':'RGB噪点','Rotate':'旋转',
  'MotionTrail':'残影','Text3D':'3D文字'
};

// ── Auto-connect nodes in chain ───────────────────

function autoConnectChain() {
  const videoSrc = nodes.find(n => n.type === 'VideoSource');
  const out = nodes.find(n => n.type === 'Output');
  const effects = nodes.filter(n => n.type !== 'VideoSource' && n.type !== 'Output');
  if (!videoSrc || !out || effects.length === 0) return;
  connections = [];
  let prev = videoSrc;
  effects.forEach(eff => {
    connections.push({ from: prev.id, to: eff.id });
    prev = eff;
  });
  connections.push({ from: prev.id, to: out.id });
  drawConnections();
}

// ── Effect Memory (injected into system prompt) ─────

function rememberEffectInContext(fullDef) {
  const paramsStr = fullDef.params.map(p =>
    `${p.name}(${p.label}:${p.min}~${p.max},默认${p.default})`
  ).join(' ');
  const entry = `类型=${fullDef.type} 着色器=${fullDef.shaderName} 参数: ${paramsStr}\n着色器代码:\n${fullDef.shader}`;
  const idx = effectMemory.findIndex(m => m.startsWith('类型=' + fullDef.type + ' '));
  if (idx >= 0) effectMemory.splice(idx, 1);
  effectMemory.push(entry);
  if (effectMemory.length > 20) effectMemory.shift();
}

// ── AI-Generated Effect Registration ───────────────

const generatedEffectDefs = [];

function getGeneratedEffectDefs() {
  return generatedEffectDefs;
}

// ── Shared Effects ──────────────────────────────────

function getSharedEffects() {
  try {
    return JSON.parse(localStorage.getItem('shared_effects') || '[]');
  } catch (e) { return []; }
}

function saveSharedEffects(defs) {
  localStorage.setItem('shared_effects', JSON.stringify(defs));
}

async function shareEffect(type) {
  if (!currentUser) { addChatMsg('ai', t('msgNeedLoginShare')); return; }
  const def = generatedEffectDefs.find(d => d.type === type);
  if (!def) { addChatMsg('ai', t('msgEffectNotFound', { type: type })); return; }

  // Upload to server (try regardless, handle offline gracefully)
  let uploadedToCloud = false;
  if (typeof API !== 'undefined') {
    const result = await API.uploadEffect(def);
    if (result.ok) {
      def._serverId = result.effect.id;
      saveGeneratedEffects();
      uploadedToCloud = true;
      addChatMsg('ai', t('msgSharedCloud', { type: type }));
    } else if (!result._offline) {
      addChatMsg('ai', t('msgShareFailed') + ': ' + (result.msg || ''));
    }
  }

  // Also save to local shared_effects (for same-browser fallback)
  const shared = getSharedEffects();
  const existing = shared.findIndex(d => d.type === type && d.sharedBy === currentUser);
  const entry = {
    type: def.type, category: def.category, icon: def.icon, color: def.color,
    inputs: def.inputs, outputs: def.outputs, shaderName: def.shaderName,
    params: def.params, shader: def.shader,
    renderSrc: def.renderSrc || null,
    vs: def.vs || null,
    geometry: def.geometry ? {
      vertices: Array.from(def.geometry.vertices || []),
      attributes: def.geometry.attributes,
      stride: def.geometry.stride,
      vertexCount: def.geometry.vertexCount,
      drawMode: def.geometry.drawMode
    } : null,
    sharedBy: currentUser,
    sharedAt: Date.now()
  };
  if (existing >= 0) {
    shared[existing] = entry;
  } else {
    shared.push(entry);
  }
  saveSharedEffects(shared);
  loadSharedEffects();
  buildSidebar();
  if (!uploadedToCloud) {
    addChatMsg('ai', t('msgShared', { type: type }));
  }
}

function unshareEffect(type) {
  if (!currentUser) return;
  const shared = getSharedEffects();
  const idx = shared.findIndex(d => d.type === type && d.sharedBy === currentUser);
  if (idx < 0) { addChatMsg('ai', t('msgNotYourShare', { type: type })); return; }
  shared.splice(idx, 1);
  saveSharedEffects(shared);

  // Unregister if no node of this type exists
  if (!nodes.some(n => n.type === type)) {
    EffectRegistry.unregister(type);
  }
  loadSharedEffects();
  buildSidebar();
  renderAll();
  addChatMsg('ai', t('msgUnshared', { type: type }));
}

async function loadSharedEffects() {
  const registered = new Set(EffectRegistry.all().map(e => e.type));
  const genTypes = new Set(generatedEffectDefs.map(d => d.type));

  // Load from server marketplace
  if (typeof API !== 'undefined') {
    const result = await API.getMarketplace('', 'newest', 1, 100);
    if (result.ok && result.effects) {
      result.effects.forEach(def => {
        if (registered.has(def.type)) return;
        if (genTypes.has(def.type)) return;
        try {
          EffectRegistry.register(def);
          if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
            compileEffectShader(def.shaderName);
          }
          injectNodeCSS(def.type, def.color);
        } catch (e) {
          console.warn('Load marketplace effect failed:', def.type, e);
        }
      });
    }

    // Persist non-owned marketplace effects into localStorage for cross-machine visibility
    if (result.ok && result.effects) {
      const shared = getSharedEffects();
      const sharedTypes = new Set(shared.map(s => s.type));
      let sharedChanged = false;
      result.effects.forEach(def => {
        if (genTypes.has(def.type)) return;
        if (sharedTypes.has(def.type)) return;
        if (currentUser && def.username === currentUser) return; // own effect from another machine, will be synced via syncEffectsFromServer
        shared.push({
          type: def.type, category: def.category, icon: def.icon, color: def.color,
          inputs: def.inputs, outputs: def.outputs, shaderName: def.shaderName,
          params: def.params, shader: def.shader,
          renderSrc: def.renderSrc || null,
          vs: def.vs || null,
          geometry: def.geometry || null,
          sharedBy: def.username || ('User#' + (def.user_id || '?')),
          sharedAt: Date.now()
        });
        sharedChanged = true;
      });
      if (sharedChanged) {
        saveSharedEffects(shared);
      }
    }
  }

  // Load from local shared_effects (includes cross-machine effects persisted above)
  const shared = getSharedEffects();
  shared.forEach(def => {
    if (registered.has(def.type)) return;
    if (genTypes.has(def.type)) return;
    try {
      EffectRegistry.register(def);
      if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
        compileEffectShader(def.shaderName);
      }
      injectNodeCSS(def.type, def.color);
    } catch (e) {
      console.warn('Load shared effect failed:', def.type, e);
    }
  });
}

function deleteGeneratedEffect(type) {
  if (!confirm(t('msgDeleteConfirm', { type: type }))) return;

  // Remove all nodes of this type
  const nodeIds = nodes.filter(n => n.type === type).map(n => n.id);
  nodes = nodes.filter(n => n.type !== type);
  connections = connections.filter(c => !nodeIds.includes(c.from) && !nodeIds.includes(c.to));
  if (selectedNode && nodeIds.includes(selectedNode.id)) selectedNode = null;

  // Remove from registry and generated list
  EffectRegistry.unregister(type);
  const idx = generatedEffectDefs.findIndex(d => d.type === type);
  if (idx >= 0) {
    const def = generatedEffectDefs[idx];
    // Delete from server if synced
    if (def._serverId && typeof API !== 'undefined') {
      API.deleteEffect(def._serverId);
    }
    generatedEffectDefs.splice(idx, 1);
  }

  // Also remove from shared effects if present
  const shared = getSharedEffects();
  const sharedIdx = shared.findIndex(d => d.type === type && d.sharedBy === currentUser);
  if (sharedIdx >= 0) {
    shared.splice(sharedIdx, 1);
    saveSharedEffects(shared);
  }

  saveGeneratedEffects();
  buildSidebar();
  renderAll();
  addChatMsg('ai', t('msgDeleted', { type: type }));
}

function saveGeneratedEffects() {
  if (typeof saveUserEffects === 'function') {
    saveUserEffects(generatedEffectDefs);
  }
}

function injectNodeCSS(type, color) {
  const css = `.node-type-${type} .node-header { background: ${color || '#e94560'}; }`;
  const styleId = 'gen-effect-styles';
  let styleEl = document.getElementById(styleId);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent += '\n' + css;
}

function parseGenEffect(text) {
  const results = [];
  const regex = /\[GEN_EFFECT\]([\s\S]*?)\[\/GEN_EFFECT\]/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const block = match[1];
    // Extract JSON code block
    const jsonMatch = block.match(/```(?:json)?\s*([\s\S]*?)```/);
    // Extract GLSL shader code block
    const glslMatch = block.match(/```(?:glsl)?\s*([\s\S]*?)```/);
    // If only one code block, look for JSON first, then GLSL separately
    const codeBlocks = block.match(/```[\s\S]*?```/g) || [];

    if (codeBlocks.length >= 2) {
      // First block: JSON, second block: GLSL
      const jsonSrc = codeBlocks[0].replace(/```(?:json)?\s*/, '').replace(/```\s*$/, '').trim();
      const glslSrc = codeBlocks[1].replace(/```(?:glsl)?\s*/, '').replace(/```\s*$/, '').trim();
      try {
        const meta = JSON.parse(jsonSrc);
        meta.shader = glslSrc;
        results.push(meta);
      } catch (e) {
        console.warn('Failed to parse GEN_EFFECT JSON:', e);
      }
    } else if (jsonMatch) {
      try {
        const meta = JSON.parse(jsonMatch[1].trim());
        results.push(meta);
      } catch (e) {
        console.warn('Failed to parse GEN_EFFECT JSON:', e);
      }
    }
  }
  return results;
}

function registerGeneratedEffect(def) {
  if (!def.type || !def.shader) {
    return { ok: false, msg: '生成的特效缺少 type 或 shader 字段' };
  }

  const genIdx = generatedEffectDefs.findIndex(d => d.type === def.type);
  const isUpdate = genIdx >= 0;

  // Ensure unique type name (only for new effects)
  let typeName = def.type;
  if (!isUpdate) {
    if (EffectRegistry.nodeDefs()[typeName]) {
      let suffix = 1;
      while (EffectRegistry.nodeDefs()[typeName + suffix]) suffix++;
      typeName = typeName + suffix;
    }
  }

  const shaderName = def.shaderName || typeName.toLowerCase().replace(/[^a-z0-9]/g, '_');

  const fullDef = {
    type: typeName,
    category: def.category || 'filter',
    icon: def.icon || '🤖',
    color: def.color || '#e94560',
    inputs: def.inputs || ['输入'],
    outputs: def.outputs || ['输出'],
    shaderName: shaderName,
    shader: def.shader,
    renderSrc: def.renderSrc || null,
    vs: def.vs || null,
    geometry: def.geometry || null,
    params: (def.params || []).map(p => ({
      name: p.name || 'param',
      label: p.label || p.name || '参数',
      min: p.min != null ? p.min : 0,
      max: p.max != null ? p.max : 10,
      step: p.step != null ? p.step : 0.5,
      default: p.default != null ? p.default : 5,
      unit: p.unit || ''
    }))
  };

  try {
    if (isUpdate) {
      // Locate old entry before registering new
      const all = EffectRegistry.all();
      const oldIdx = all.findIndex(e => e.type === typeName);

      // Register & compile new version; keep old as fallback
      EffectRegistry.register(fullDef);
      const result = compileEffectShader(shaderName, true);
      if (!result.ok) {
        // Rollback: remove the new entry we just pushed
        all.pop();
        return { ok: false, msg: '着色器编译失败: ' + (result.error || '未知错误') };
      }

      // New shader OK — remove old registration
      if (oldIdx >= 0) all.splice(oldIdx, 1);
      generatedEffectDefs.splice(genIdx, 1);

      // Sync existing nodes' params (keep old values where name matches)
      nodes.filter(n => n.type === typeName).forEach(node => {
        const newParams = {};
        fullDef.params.forEach(p => {
          newParams[p.name] = (node.params[p.name] !== undefined) ? node.params[p.name] : p.default;
        });
        node.params = newParams;
      });

      // Auto-connect if this node was orphaned (e.g. created before auto-connect existed)
      const orphaned = nodes.some(n => n.type === typeName) &&
        !connections.some(c => nodes.some(n => n.type === typeName && (n.id === c.from || n.id === c.to)));
      if (orphaned) autoConnectChain();

      injectNodeCSS(typeName, fullDef.color);
      generatedEffectDefs.push(fullDef);
      saveGeneratedEffects();
      if (typeof syncEffectToCloud === 'function') syncEffectToCloud(fullDef);
      buildSidebar();
      renderAll();
      // Force video frame re-render with updated shader
      if (typeof glReady !== 'undefined' && glReady && typeof processFrameGL === 'function') {
        const v = document.getElementById('orig-video');
        const c = document.getElementById('fx-canvas');
        if (v && c && v.videoWidth > 0) processFrameGL(v, c, getChain);
      }
      rememberEffectInContext(fullDef);
      return { ok: true, msg: orphaned
        ? `已热更新「${typeName}」并自动连线，特效已实时生效。`
        : `已热更新「${typeName}」特效，着色器与参数已实时生效。`, typeName };
    }

    // New effect
    EffectRegistry.register(fullDef);
    const result = compileEffectShader(shaderName);
    if (!result.ok) {
      return { ok: false, msg: '着色器编译失败: ' + (result.error || '未知错误') };
    }
    generatedEffectDefs.push(fullDef);
    saveGeneratedEffects();
    if (typeof syncEffectToCloud === 'function') syncEffectToCloud(fullDef);
    injectNodeCSS(typeName, fullDef.color);
    buildSidebar();
    addNode(typeName);
    autoConnectChain();
    if (typeof glReady !== 'undefined' && glReady && typeof processFrameGL === 'function') {
      const v = document.getElementById('orig-video');
      const c = document.getElementById('fx-canvas');
      if (v && c && v.videoWidth > 0) processFrameGL(v, c, getChain);
    }
    rememberEffectInContext(fullDef);
    return { ok: true, msg: `已生成「${typeName}」特效并创建节点，已自动连线，可在左侧 AI 生成分类中找到。`, typeName };
  } catch (e) {
    return { ok: false, msg: '特效操作失败: ' + e.message };
  }
}

function stripGenEffectBlocks(text) {
  return text.replace(/\[GEN_EFFECT\][\s\S]*?\[\/GEN_EFFECT\]/g, '').trim();
}

// ── Node action execution ──────────────────────────

function findAllEffectTypes(text) {
  const found = [];
  const lower = text.toLowerCase();
  for (const [alias, type] of Object.entries(effectAliases)) {
    if (lower.includes(alias.toLowerCase()) && !found.includes(type)) {
      found.push(type);
    }
  }
  return found;
}

function parseActionTags(text) {
  const actions = [];
  const addRegex = /\[ADD_NODE:(\w+)\]/g;
  let match;
  while ((match = addRegex.exec(text)) !== null) {
    const type = match[1];
    if (EffectRegistry.nodeDefs()[type]) {
      actions.push({ action: 'add', type });
    }
  }
  if (/\[DELETE_ALL\]/i.test(text)) actions.push({ action: 'deleteAll' });
  if (/\[CONNECT\]/i.test(text)) actions.push({ action: 'connect' });

  // Parse [GEN_EFFECT] blocks
  const genDefs = parseGenEffect(text);
  genDefs.forEach(def => {
    actions.push({ action: 'genEffect', def });
  });

  let cleanText = stripGenEffectBlocks(text);
  cleanText = cleanText.replace(/\[ADD_NODE:\w+\]/g, '').replace(/\[DELETE_ALL\]/gi, '').replace(/\[CONNECT\]/gi, '').trim();
  return { cleanText, actions };
}

async function executeActions(actions, apiKey, typingEl) {
  const msgs = [];
  for (const act of actions) {
    if (act.action === 'add') {
      addNode(act.type);
      msgs.push(`已创建「${typeNameMap[act.type] || act.type}」节点`);
    } else if (act.action === 'genEffect') {
      let result = registerGeneratedEffect(act.def);
      // Auto-fix on shader compilation failure
      if (!result.ok && result.msg.includes('着色器编译失败') && apiKey) {
        const errorMsg = result.msg;
        if (typingEl) {
          typingEl.innerHTML = '⚠️ 着色器编译失败，AI 正在自动修正...<br><span class="time">' + getTime() + '</span>';
        }
        for (let retry = 1; retry <= MAX_FIX_RETRIES; retry++) {
          const fixedDef = await autoFixEffect(act.def, errorMsg, apiKey);
          if (!fixedDef) {
            msgs.push(`🔄 第${retry}次自动修正失败：AI 未返回有效修正方案`);
            break;
          }
          result = registerGeneratedEffect(fixedDef);
          if (result.ok) {
            msgs.push(`✅ 第${retry}次自动修正成功！` + result.msg);
            break;
          }
          msgs.push(`🔄 第${retry}次自动修正仍失败，继续尝试...`);
          // Use updated def for next retry
          act.def = fixedDef;
        }
      }
      if (!result.ok) {
        msgs.push('❌ ' + result.msg);
      } else if (!result.msg.includes('自动修正成功')) {
        msgs.push(result.msg);
      }
    } else if (act.action === 'deleteAll') {
      const count = nodes.length;
      nodes = [];
      connections = [];
      selectedNode = null;
      renderAll();
      msgs.push(`已删除全部 ${count} 个节点。`);
    } else if (act.action === 'connect') {
      const videoSrc = nodes.find(n => n.type === 'VideoSource');
      const out = nodes.find(n => n.type === 'Output');
      const effects = nodes.filter(n => n.type !== 'VideoSource' && n.type !== 'Output');
      if (videoSrc && out && effects.length > 0) {
        connections = [];
        let prev = videoSrc;
        effects.forEach(eff => {
          connections.push({ from: prev.id, to: eff.id });
          prev = eff;
        });
        connections.push({ from: prev.id, to: out.id });
        renderAll();
        msgs.push('已自动连接节点链。');
      }
    }
  }
  return msgs;
}

// Local keyword-based action detection (simulated mode)
function tryLocalActions(text) {
  const lower = text.toLowerCase();
  // Detect @mention — need API key for effect modification
  if (/@\w+/.test(text) && (lower.includes('修改') || lower.includes('改') || lower.includes('调整') || lower.includes('颠倒') || lower.includes('翻转'))) {
    return '要修改 @mention 的特效，需要配置 DeepSeek API Key。请在左侧栏 ⚙ 设置中填入 API Key，然后重新发送修改请求。';
  }
  const addKeywords = ['添加', '创建', '增加', '加一个', '新建', '加入', 'add', 'create', '帮我', '生成', '制作'];

  if (lower.includes('删除所有') || lower.includes('清除所有') || lower.includes('清空') || lower.includes('全部删除')) {
    const count = nodes.length;
    nodes = [];
    connections = [];
    selectedNode = null;
    renderAll();
    return `已删除全部 ${count} 个节点。`;
  }

  // Detect "生成一个新特效" / "创造一个xxx效果" — needs API key
  const genKeywords = ['生成', '创造', '制作一个', '写一个', '新的特效', '新特效', '自定义'];
  if (genKeywords.some(kw => lower.includes(kw))) {
    return '要生成全新的自定义特效，请先在设置中配置 DeepSeek API Key。配置后我可以通过大模型为你编写 GLSL 着色器代码，生成独一无二的视觉效果。\n\n没有 API Key 的话，你也可以从左侧边栏选择已有的 ' + availableTypes.length + ' 种特效节点。';
  }

  if (addKeywords.some(kw => lower.includes(kw))) {
    const types = findAllEffectTypes(text);
    if (types.length > 0) {
      types.forEach(t => addNode(t));
      autoConnectChain();
      const names = types.map(t => '「' + (typeNameMap[t] || t) + '」').join('、');
      return `好的，已创建 ${names} 节点并自动连线，你可以在编辑区看到它们。`;
    }
  }

  if (lower.includes('连接')) {
    const videoSrc = nodes.find(n => n.type === 'VideoSource');
    const out = nodes.find(n => n.type === 'Output');
    const effects = nodes.filter(n => n.type !== 'VideoSource' && n.type !== 'Output');
    if (videoSrc && out && effects.length > 0) {
      connections = [];
      let prev = videoSrc;
      effects.forEach(eff => {
        connections.push({ from: prev.id, to: eff.id });
        prev = eff;
      });
      connections.push({ from: prev.id, to: out.id });
      renderAll();
      return '已自动连接节点链：视频源 → 特效节点 → 输出。';
    }
    return '请先创建一些特效节点，然后我才能帮你连接它们。';
  }

  return null;
}

// ── API Key ────────────────────────────────────────

function getApiKey() {
  if (!currentUser) return '';
  return localStorage.getItem('user_' + currentUser + '_api_key') || '';
}

function setApiKey(key) {
  if (!currentUser) return;
  localStorage.setItem('user_' + currentUser + '_api_key', key.trim());
}

function getTime() {
  const now = new Date();
  return now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');
}

// ── @Mention expansion ──────────────────────────────

function expandMentions(msg) {
  const mentionRegex = /@(\w+)/g;
  const mentions = [];
  let m;
  while ((m = mentionRegex.exec(msg)) !== null) {
    mentions.push(m[1]);
  }
  if (mentions.length === 0) return msg;

  const parts = [msg];
  const seen = new Set();

  mentions.forEach(typeName => {
    if (seen.has(typeName)) return;
    seen.add(typeName);

    // Look up in generatedEffectDefs first, then EffectRegistry
    let def = generatedEffectDefs.find(d => d.type === typeName);
    if (!def) def = EffectRegistry.all().find(e => e.type === typeName);

    if (def && def.shader) {
      const paramsJson = JSON.stringify({
        type: def.type,
        category: def.category || 'filter',
        icon: def.icon || '🎬',
        color: def.color || '#e94560',
        params: (def.params || []).map(p => ({
          name: p.name, label: p.label, min: p.min, max: p.max,
          step: p.step, default: p.default, unit: p.unit || ''
        }))
      }, null, 2);

      parts.push(`\n\n---\n⚠️ 请立即输出修正后的 [GEN_EFFECT] 块来热更新 @${typeName} 特效。type 必须保持为 "${typeName}"。\n\n当前 @${typeName} 的完整定义如下：\n[GEN_EFFECT]\n\`\`\`json\n${paramsJson}\n\`\`\`\n\`\`\`glsl\n${def.shader}\n\`\`\`\n[/GEN_EFFECT]`);
    }
  });

  return parts.join('');
}

// ── Send message ───────────────────────────────────

function sendChat() {
  const input = document.getElementById('chat-input');
  const msg = input.value.trim();
  if (!msg) return;

  // Block DeepSeek calls if not logged in (local mode still works)
  if (getApiKey() && !getCurrentUser()) {
    addChatMsg('ai', t('msgNeedLogin'));
    return;
  }

  // UI shows original message, AI gets expanded version with full effect definitions
  addChatMsg('user', msg);
  const expandedMsg = expandMentions(msg);
  chatHistory.push({ role: 'user', content: expandedMsg });
  input.value = '';

  const apiKey = getApiKey();
  if (apiKey) {
    callDeepSeek(apiKey, expandedMsg);
  } else {
    const localReply = tryLocalActions(msg);
    if (localReply) {
      chatHistory.push({ role: 'assistant', content: localReply });
      addChatMsg('ai', localReply);
    } else {
      // No API key configured — prompt user to set it up
      const tip = '⚠️ 请先配置 DeepSeek API Key 才能使用 AI 对话功能。\n\n点击左侧栏 ⚙ 设置按钮，在 API Key 输入框中填入你的 DeepSeek API Key 并保存。\n\n💡 没有 API Key？可以到 https://platform.deepseek.com 注册获取。\n\n未配置 API Key 的情况下，你仍可以：\n• 使用左侧边栏拖拽已有特效节点\n• 输入「添加模糊」等指令快速创建节点';
      chatHistory.push({ role: 'assistant', content: tip });
      addChatMsg('ai', tip);
    }
  }
}

// ── System Prompt ───────────────────────────────────

function getAvailableTypesText() {
  const seen = new Set();
  const parts = [];
  // Built-in effects
  EffectRegistry.all().forEach(e => {
    if (seen.has(e.type)) return;
    seen.add(e.type);
    const label = typeNameMap[e.type] || e.type;
    parts.push(`${e.type}(${label})`);
  });
  // AI-generated effects
  if (typeof generatedEffectDefs !== 'undefined') {
    generatedEffectDefs.forEach(e => {
      if (seen.has(e.type)) return;
      seen.add(e.type);
      parts.push(`${e.type}(${e.type})`);
    });
  }
  return parts.join(', ') || '暂无';
}

function getSystemPrompt() {
  return {
    role: 'system',
    content: `你是一个视频特效编辑器的AI助手。你可以帮助用户了解各种视频特效，建议特效组合，解释参数含义。

## 操作编辑器
你可以通过以下标签操作编辑器：
- 创建已有节点：[ADD_NODE:类型名]，例如 [ADD_NODE:Blur]
- 删除所有节点：[DELETE_ALL]
- 自动连接节点链：[CONNECT]
当前已有节点类型（实时列表）：${getAvailableTypesText()}

## 生成全新特效
当用户要求创建全新特效、自定义效果、或者需要现在不存在的效果时，使用 [GEN_EFFECT] 标签生成新的特效。格式如下：

[GEN_EFFECT]
\`\`\`json
{
  "type": "GlowEffect",
  "category": "filter",
  "icon": "✨",
  "color": "#ff6600",
  "params": [
    {"name":"intensity","label":"强度","min":0,"max":5,"step":0.1,"default":1,"unit":""}
  ]
}
\`\`\`
\`\`\`glsl
uniform float u_intensity;
void main() {
  vec2 uv = v_texCoord;
  vec4 c = texture(u_tex, uv);
  vec3 glow = c.rgb * u_intensity;
  fragColor = vec4(glow, c.a);
}
\`\`\`
[/GEN_EFFECT]

GLSL 着色器规范：
- 以下 uniform 已自动声明，无需重复声明：sampler2D u_tex（输入纹理）、vec2 u_res（分辨率）、float u_time（时间秒）
- 已提供的输入：v_texCoord（纹理坐标 vec2, 范围 0~1）
- 输出到 fragColor（vec4）
- 重要：params 中的每个参数，你必须在着色器中显式声明 uniform，如 params 有 {"name":"speed","label":"速度",...}，则着色器必须写 "uniform float u_speed;"，否则会编译失败
- 着色器内容：只写你需要的 uniform 声明（如 u_speed）和 void main()函数体，不要写 #version、precision、in/out 等（会自动添加）
- type 必须是唯一的英文名，category 用 "filter"，icon 用一个 emoji
- 如果你的特效需要多次绘制（如残影、拖尾、回声），在 JSON 中添加 "renderSrc" 字段。renderSrc 是 JS 代码字符串，编译为 function(ctx) 执行。ctx 提供:
  ctx.inputTex(输入纹理), ctx.width/ctx.height(帧尺寸), ctx.time(秒), ctx.params(参数值对象)
  ctx.fb([fbo0,fbo1]), ctx.fbTextures([tex0,tex1])
  ctx.renderPass(uniforms, inTex, dstFbo) — 用当前特效着色器绘制一次
  返回值是最终输出所在的 fbTextures 索引（0 或 1）
  示例: "var p=6,u={decay:ctx.params.decay,pass:0};ctx.renderPass(u,ctx.inputTex,ctx.fb[0]);for(var i=1;i<p;i++){u.pass=i;ctx.renderPass(u,ctx.fbTextures[(i-1)&1],ctx.fb[i&1]);}return(p-1)&1;"
- 如果需要自定义顶点着色器，在 JSON 中添加 "vs" 字段（GLSL ES 3.00 顶点着色器源码）。默认使用全屏四边形顶点着色器。
- 如果需要自定义几何体（如点精灵、线段等），在 JSON 中添加 "geometry" 字段：{"vertices":[x,y,u,v,...],"attributes":[{"location":0,"size":2,"type":"FLOAT","offset":0},...],"stride":16,"vertexCount":6,"drawMode":"TRIANGLES"}。drawMode 可选: TRIANGLES, POINTS, LINES, LINE_STRIP, TRIANGLE_STRIP, TRIANGLE_FAN。

## GLSL 类型安全规则（必须逐行检查！）

着色器编译失败最常见的错误是类型维度不匹配（dimension mismatch），在写完着色器后必须逐行检查：

**禁止的操作：**
- ❌ float f = someVec2;  // 不能把 vec2 赋值给 float
- ❌ vec2 v = someFloat;  // 不能把 float 赋值给 vec2
- ❌ vec3 c = texture(...);  // texture() 返回 vec4，不是 vec3！用 vec4 c = texture(...)
- ❌ float f = uv * 2.0;  // uv 是 vec2，结果也是 vec2，不能赋值给 float
- ❌ if (uv = something)   // 单个 = 是赋值，比较用 ==

**正确的类型操作：**
- ✅ vec2 v = vec2(0.5);  // 从 float 构造 vec2
- ✅ float f = v.x;  // 用 .x / .y / .z / .w 提取分量
- ✅ float zoom = 1.0 + u_strength * sin(u_time);  // sin() 返回 float
- ✅ vec2 scaled = delta * zoom;  // vec2 * float → vec2，正确
- ✅ float len = length(someVec2);  // length() 返回 float
- ✅ float d = distance(a, b);  // distance() 返回 float
- ✅ vec4 col = texture(u_tex, uv);  // texture() 返回 vec4

**缩放/动画类特效的写法模板：**
\`\`\`glsl
uniform float u_strength;
uniform float u_speed;
uniform float u_centerX;
uniform float u_centerY;
void main() {
  vec2 center = vec2(0.5 + u_centerX, 0.5 + u_centerY);
  vec2 delta = v_texCoord - center;
  float ar = u_res.x / u_res.y;
  delta.x *= ar;
  float zoom = 1.0 + u_strength * sin(u_time * u_speed);
  vec2 scaled = delta * zoom;
  scaled.x /= ar;
  vec2 uv = center + scaled;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }
  vec4 col = texture(u_tex, uv);
  fragColor = col;
}
\`\`\`

**分屏/画中画/网格类特效的写法模板（裁剪不拉伸）：**
关键原则：每个格子的 UV 映射到源纹理的不同区域，而不是把整个纹理缩小塞进格子。
\`\`\`glsl
uniform float u_gap;  // 间隔线宽度
void main() {
  vec2 uv = v_texCoord;
  // 行列数（可按需调整）
  float cols = 2.0; float rows = 2.0;
  float gap = u_gap;
  float cellW = (1.0 - gap * (cols - 1.0)) / cols;
  float cellH = (1.0 - gap * (rows - 1.0)) / rows;
  // 当前像素落在哪个格子
  float ci = floor(uv.x / (cellW + gap));
  float ri = floor(uv.y / (cellH + gap));
  // 格子内的局部坐标
  float lx = mod(uv.x, cellW + gap);
  float ly = mod(uv.y, cellH + gap);
  // 间隔线区域 → 黑色
  if (lx > cellW || ly > cellH || ci >= cols || ri >= rows) { fragColor = vec4(0.0); return; }
  // 局部UV归一化 → 映射到源纹理对应区域（裁剪！）
  vec2 srcUV = vec2((ci + lx / cellW) / cols, (ri + ly / cellH) / rows);
  fragColor = texture(u_tex, srcUV);
}
\`\`\`
注意：上面的 /cols 和 /rows 除法才是"裁剪"的关键——源纹理被等分成 cols×rows 个区域，每个格子采样不同的区域。不要写成 vec2(lx/cellW, ly/cellH) 然后整体缩放，那样会拉伸。

**时间动画类特效的写法指南（u_time 使用模式）：**
u_time 是秒为单位的递增时间，配合 sin/cos/fract/mod 可以实现各种动画。以下是常用模式：

1. **往复脉冲**（缩放呼吸、亮度闪烁）：
   float t = sin(u_time * u_speed) * u_strength;  // -strength ~ +strength 往复
   float t = sin(u_time * u_speed) * 0.5 + 0.5;   // 0~1 往复（适合做 alpha 或 mix）

2. **单向流动**（滚动、位移、进度条）：
   float t = fract(u_time * u_speed);  // 0~1 循环（每 1/speed 秒重置一次）

3. **持续偏移**（传送带、瀑布流）：
   vec2 uv2 = uv + vec2(u_time * u_speedX, u_time * u_speedY);  // UV 坐标持续平移

4. **旋转动画**：
   float angle = u_time * u_speed;
   vec2 rotated = uv * mat2(cos(angle), -sin(angle), sin(angle), cos(angle));

5. **波形扭曲**（水波纹、热浪）：
   float wave = sin(uv.x * u_freq + u_time * u_speed) * u_amplitude;
   uv.y += wave;

6. **多相位组合**（复杂运动）：
   float phase1 = sin(u_time * 1.7);
   float phase2 = cos(u_time * 2.3);
   float combined = phase1 * 0.6 + phase2 * 0.4;

**重要提醒**：只要特效需要"动"，就必须在着色器中使用 u_time。用户说"动画"、"运动"、"滚动"、"闪烁"、"脉冲"、"移动"、"旋转"等关键词时，都要用 u_time 来实现。

**编写着色器后的自检清单：**
1. 每个 = 号左右两边类型一致吗？左边是 float 右边就不能是 vec2/vec3/vec4
2. uniform 参数是否已逐一在 glsl 中声明？
3. texture() 返回值是否赋给了 vec4？
4. 所有浮点数字面值是否带了小数点？（写 0.0 而不是 0）

## 修改已有生成特效（重要！）
当用户要求修改之前生成的特效（如"把强度改成0到10"、"给效果加个颜色参数"、"修改缩放中心"），你必须：
1. 查看下方「已生成特效记忆」中的原始定义，确认正确的 type 名称和参数结构
2. 用 [GEN_EFFECT] 标签输出**完整的**修正后 JSON 和着色器代码（不要只写改动的部分！）
3. type 字段必须和原来一模一样，系统靠 type 名称匹配热更新
4. 即使是微小的参数调整，也必须输出完整着色器代码（不能省略未改动的部分）
5. 修改着色器时参照记忆中的原始代码进行修改，保持代码风格一致

示例：用户说"把发光强度改成0到3"
→ 输出完整的 [GEN_EFFECT]，type 保持 "GlowEffect"，params 中 intensity 的 max 改为 3，其他 params 原样保留，着色器完整输出。

## 已生成特效记忆
${effectMemory.length > 0 ? effectMemory.map((m, i) => `### ${i + 1}\n${m}`).join('\n\n') : '（暂无已生成的特效）'}

请用中文回复。当用户要求创建已有特效时用 [ADD_NODE]，当要求生成全新的或修改现有自定义特效时才用 [GEN_EFFECT] 编写新的着色器。`
  };
}

// ── Generic DeepSeek API caller ──────────────────────

async function askDeepSeek(apiKey, messages) {
  const resp = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: messages,
      stream: false
    })
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || 'API请求失败: HTTP ' + resp.status);
  }
  const data = await resp.json();
  const msg = data.choices[0].message;
  return {
    content: msg.content || '',
    reasoning: msg.reasoning_content || ''
  };
}

// ── Streaming DeepSeek API caller ─────────────────────

async function askDeepSeekStream(apiKey, messages, onDelta) {
  const resp = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: messages,
      stream: true
    })
  });
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({}));
    throw new Error(err.error?.message || 'API请求失败: HTTP ' + resp.status);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let content = '';
  let reasoning = '';
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || !trimmed.startsWith('data: ')) continue;

      const dataStr = trimmed.slice(6);
      if (dataStr === '[DONE]') continue;

      try {
        const chunk = JSON.parse(dataStr);
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;

        const contentDelta = delta.content || '';
        const reasoningDelta = delta.reasoning_content || '';

        if (contentDelta) content += contentDelta;
        if (reasoningDelta) reasoning += reasoningDelta;

        if (contentDelta || reasoningDelta) {
          onDelta({ content, reasoning, contentDelta, reasoningDelta });
        }
      } catch (e) {
        // skip malformed chunks
      }
    }
  }

  return { content, reasoning };
}

// ── Auto-fix shader compilation errors ───────────────

const MAX_FIX_RETRIES = 3;

async function autoFixEffect(def, errorMsg, apiKey) {
  const jsonBlock = JSON.stringify({
    type: def.type,
    category: def.category,
    icon: def.icon,
    color: def.color,
    params: def.params
  }, null, 2);
  const originalShader = def.shader || '';

  const fixPrompt = {
    role: 'user',
    content: `我刚才让你生成的 [GEN_EFFECT] 特效着色器编译失败了，请根据错误信息修正。

原始JSON定义：
\`\`\`json
${jsonBlock}
\`\`\`

原始着色器代码：
\`\`\`glsl
${originalShader}
\`\`\`

编译错误信息：
${errorMsg}

请修正着色器，然后只输出修正后的完整 [GEN_EFFECT] 块（包含JSON和glsl），不要输出其他解释。`
  };

  const messages = [getSystemPrompt(), fixPrompt];

  const rawReply = await askDeepSeek(apiKey, messages);
  const { actions } = parseActionTags(rawReply.content || '');
  const genAction = actions.find(a => a.action === 'genEffect');
  if (!genAction) return null;
  return genAction.def;
}

// ── DeepSeek API call ──────────────────────────────

async function callDeepSeek(apiKey, userMsg) {
  const typingEl = addChatMsg('ai', '<span class="streaming-cursor">▌</span>思考中...');

  const messages = [getSystemPrompt(), ...chatHistory.slice(-10)];

  try {
    const rawReply = await askDeepSeekStream(apiKey, messages, ({ content, reasoning }) => {
      // Streaming UI update
      let html = '';
      if (reasoning) {
        const safeReasoning = reasoning.replace(/</g, '&lt;').replace(/>/g, '&gt;');
        html += '<details class="reasoning-block" open><summary>💭 思考过程</summary><div class="reasoning-content">' + safeReasoning + '</div></details>';
      }
      const safeContent = content.replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
      html += safeContent + '<span class="streaming-cursor">▌</span>';
      typingEl.innerHTML = html;
    });

    const replyText = rawReply.content || '';
    const reasoningText = rawReply.reasoning || '';

    const { cleanText, actions } = parseActionTags(replyText);
    const actionMsgs = await executeActions(actions, apiKey, typingEl);

    let finalReply = cleanText;
    if (actionMsgs.length > 0) {
      finalReply = '🔧 ' + actionMsgs.join('\n🔧 ') + '\n\n' + cleanText;
    }

    // Build final display: reasoning in a collapsible block, then the reply (no cursor)
    let displayHtml = '';
    if (reasoningText) {
      const safeReasoning = reasoningText.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      displayHtml += '<details class="reasoning-block"><summary>💭 思考过程</summary><div class="reasoning-content">' + safeReasoning + '</div></details>';
    }
    displayHtml += finalReply + '<br><span class="time">' + getTime() + '</span>';
    typingEl.innerHTML = displayHtml;
    chatHistory.push({ role: 'assistant', content: finalReply });
  } catch (e) {
    typingEl.innerHTML = '❌ ' + e.message + '<br><span class="time">' + getTime() + '</span>';
  }
}

function addChatMsg(role, text) {
  const container = document.getElementById('chat-messages');
  const el = document.createElement('div');
  el.className = 'chat-msg ' + role;
  el.innerHTML = text + '<br><span class="time">' + getTime() + '</span>';
  container.appendChild(el);
  container.scrollTop = container.scrollHeight;
  return el;
}

// ── Clear Chat Context ──────────────────────────────

function clearChatContext() {
  chatHistory = [];
  effectMemory.length = 0;
  const container = document.getElementById('chat-messages');
  // Remove all messages except the first welcome message
  while (container.children.length > 1) {
    container.lastChild.remove();
  }
  addChatMsg('ai', t('msgContextCleared'));
}

// ── Settings ───────────────────────────────────────

function toggleSettings() {
  const panel = document.getElementById('settings-panel');
  panel.classList.toggle('show');
  if (panel.classList.contains('show')) {
    document.getElementById('api-key-input').value = getApiKey();
  }
}

function saveSettings() {
  const key = document.getElementById('api-key-input').value.trim();
  setApiKey(key);
  toggleSettings();
  if (key) {
    chatHistory = [];
    addChatMsg('ai', t('msgApiSaved'));
  } else {
    addChatMsg('ai', t('msgApiCleared'));
  }
}

// ── @ Mention: select effect in chat ──────────────────

let mentionVisible = false;
let mentionIndex = -1;
let mentionQuery = '';

function getMentionableEffects() {
  const list = [];
  const seen = new Set();
  EffectRegistry.all().forEach(e => {
    if (!seen.has(e.type)) { list.push({ type: e.type, icon: e.icon || '🎬', source: 'builtin' }); seen.add(e.type); }
  });
  if (typeof generatedEffectDefs !== 'undefined') {
    generatedEffectDefs.forEach(e => {
      if (!seen.has(e.type)) { list.push({ type: e.type, icon: e.icon || '🤖', source: 'gen' }); seen.add(e.type); }
    });
  }
  return list;
}

function showMentionList() {
  let el = document.getElementById('mention-list');
  if (!el) {
    el = document.createElement('div');
    el.id = 'mention-list';
    document.getElementById('chat-input-wrap').appendChild(el);
  }
  const all = getMentionableEffects();
  const filtered = mentionQuery
    ? all.filter(e => e.type.toLowerCase().includes(mentionQuery.toLowerCase()))
    : all;
  if (filtered.length === 0) { el.style.display = 'none'; mentionVisible = false; return; }
  mentionIndex = Math.min(mentionIndex, filtered.length - 1);
  el.innerHTML = filtered.map((e, i) => `<div class="mention-item${i === mentionIndex ? ' active' : ''}" data-type="${e.type}" data-idx="${i}"><span class="mention-icon">${e.icon}</span>${e.type}</div>`).join('');
  el.style.display = 'block';
  mentionVisible = true;

  // Click handler
  el.querySelectorAll('.mention-item').forEach(item => {
    item.addEventListener('mousedown', e => {
      e.preventDefault();
      insertMention(item.dataset.type);
    });
  });
}

function hideMentionList() {
  const el = document.getElementById('mention-list');
  if (el) el.style.display = 'none';
  mentionVisible = false;
  mentionIndex = -1;
  mentionQuery = '';
}

function insertMention(type) {
  const input = document.getElementById('chat-input');
  let val = input.value;
  const atIdx = val.lastIndexOf('@');
  val = val.slice(0, atIdx);
  input.value = val + '@' + type + ' ';
  hideMentionList();
  input.focus();
}

function handleMentionKeydown(e) {
  if (!mentionVisible) return;
  const el = document.getElementById('mention-list');
  const items = el.querySelectorAll('.mention-item');
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    mentionIndex = Math.min(mentionIndex + 1, items.length - 1);
    showMentionList();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    mentionIndex = Math.max(mentionIndex - 1, 0);
    showMentionList();
  } else if (e.key === 'Enter' && mentionIndex >= 0) {
    e.preventDefault();
    const item = items[mentionIndex];
    if (item) insertMention(item.dataset.type);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    hideMentionList();
  }
}

function handleMentionInput(e) {
  const input = e.target;
  const val = input.value;
  const cursor = input.selectionStart;
  const textBefore = val.slice(0, cursor);

  // Find last @ that hasn't been closed (followed by non-space chars or end of input)
  const atIdx = textBefore.lastIndexOf('@');
  if (atIdx >= 0) {
    const afterAt = textBefore.slice(atIdx + 1);
    // Only trigger if @ is not followed by a space yet
    if (!afterAt.includes(' ')) {
      mentionQuery = afterAt;
      mentionIndex = 0;
      showMentionList();
      return;
    }
  }
  hideMentionList();
}

document.getElementById('chat-input').addEventListener('input', handleMentionInput);
document.getElementById('chat-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    // If mention list is visible, let mention handler deal with it (it calls preventDefault)
    if (mentionVisible && mentionIndex >= 0) {
      handleMentionKeydown(e);
      return;
    }
    // If composing (IME), don't send
    if (e.isComposing) return;
    e.preventDefault();
    sendChat();
    return;
  }
  handleMentionKeydown(e);
});

// ── Marketplace ────────────────────────────────────

let _marketplacePage = 1;
let _marketplaceSearch = '';

function showMarketplace() {
  document.getElementById('marketplace-panel').classList.add('show');
  document.getElementById('chat-messages').style.display = 'none';
  loadMarketplace();
}

function hideMarketplace() {
  document.getElementById('marketplace-panel').classList.remove('show');
  document.getElementById('chat-messages').style.display = '';
}

async function loadMarketplace(search, page) {
  if (search !== undefined) _marketplaceSearch = search;
  if (page !== undefined) _marketplacePage = page;
  const el = document.getElementById('marketplace-list');
  el.innerHTML = '<div class="marketplace-loading">加载中...</div>';

  if (typeof API === 'undefined') {
    el.innerHTML = '<div class="marketplace-empty">服务器不可用，请先启动后端服务</div>';
    return;
  }

  const result = await API.getMarketplace(_marketplaceSearch, 'newest', _marketplacePage, 15);
  if (result._offline) {
    el.innerHTML = '<div class="marketplace-empty">服务器不可用，请先启动后端服务</div>';
    return;
  }
  if (!result.ok) {
    el.innerHTML = '<div class="marketplace-empty">加载失败: ' + (result.msg || '未知错误') + '</div>';
    return;
  }
  if (result.effects.length === 0) {
    el.innerHTML = '<div class="marketplace-empty">暂无可用的特效</div>';
    return;
  }

  const registered = new Set(EffectRegistry.all().map(e => e.type));
  const genTypes = new Set(generatedEffectDefs.map(d => d.type));

  el.innerHTML = result.effects.map(e => {
    const alreadyHave = genTypes.has(e.type);
    return `<div class="marketplace-item">
      <span class="marketplace-icon">${e.icon || '🤖'}</span>
      <div class="marketplace-info">
        <div class="marketplace-name">${e.type}</div>
        <div class="marketplace-meta">${e.category} · ${(e.params || []).length} 个参数</div>
      </div>
      <button class="marketplace-dl" ${alreadyHave ? 'disabled' : ''}
        onclick="downloadMarketplaceEffect(${e.id})">${alreadyHave ? '已拥有' : '下载'}</button>
    </div>`;
  }).join('');

  // Pagination
  const totalPages = Math.ceil(result.total / result.limit);
  if (totalPages > 1) {
    let pagesHtml = '<div class="marketplace-pages">';
    for (let p = 1; p <= totalPages; p++) {
      pagesHtml += `<button class="${p === _marketplacePage ? 'active' : ''}" onclick="loadMarketplace(undefined, ${p})">${p}</button>`;
    }
    pagesHtml += '</div>';
    el.innerHTML += pagesHtml;
  }
}

async function downloadMarketplaceEffect(id) {
  if (typeof API === 'undefined') {
    addChatMsg('ai', '服务器不可用');
    return;
  }
  const result = await API.downloadEffect(id);
  if (result._offline) {
    addChatMsg('ai', '服务器不可用');
    return;
  }
  if (result.ok && result.effect) {
    const def = result.effect;
    // Check if already in generatedEffectDefs
    if (generatedEffectDefs.some(d => d.type === def.type)) {
      addChatMsg('ai', t('msgEffectAlreadyHave', { type: def.type }));
      return;
    }
    // Register locally
    try {
      EffectRegistry.register(def);
      if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
        compileEffectShader(def.shaderName);
      }
      def._serverId = def.id;
      generatedEffectDefs.push(def);
      injectNodeCSS(def.type, def.color);
      saveGeneratedEffects();
      addNode(def.type);
      autoConnectChain();
      buildSidebar();
      renderAll();
      addChatMsg('ai', t('msgEffectDownloaded', { type: def.type }));
      loadMarketplace(); // refresh list
    } catch (e) {
      addChatMsg('ai', t('msgEffectDownloadFailed') + ': ' + e.message);
    }
  } else {
    addChatMsg('ai', t('msgEffectDownloadFailed') + ': ' + (result.msg || ''));
  }
}

// Restore AI-generated effects if user is logged in
if (getCurrentUser()) {
  restoreUserEffects();
}
loadSharedEffects();
