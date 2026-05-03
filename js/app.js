// ── App initialization ───────────────────────────────
const origVideo = document.getElementById('orig-video');
const fxCanvas = document.getElementById('fx-canvas');
let animFrameId = null;

// ── Render loop ──────────────────────────────────────
function renderLoop() {
  if (glReady) {
    processFrameGL(origVideo, fxCanvas, getChain);
  }
  if (fxCanvas.width && fxCanvas.height) {
    document.getElementById('fx-res').textContent = fxCanvas.width + '×' + fxCanvas.height;
  }
  animFrameId = requestAnimationFrame(renderLoop);
}

// ── Sidebar category toggle ──────────────────────────
function toggleCategory(header) {
  header.classList.toggle('collapsed');
  header.nextElementSibling.classList.toggle('hidden');
}

// ── Build sidebar from registry ──────────────────────
function buildSidebar() {
  const sidebar = document.getElementById('fx-sidebar');
  const groups = EffectRegistry.sidebarGroups();
  const catLabelMap = { '📋 基本节点': t('catBasic'), '🎨 CSS 滤镜': t('catFilter'), '🖼️ Canvas 特效': t('catCanvas') };
  let html = groups.map(g => `
    <div class="cat-header" onclick="toggleCategory(this)"><span>${catLabelMap[g.label] || g.label}</span><span class="arrow">▼</span></div>
    <div class="cat-body">
      ${g.items.map(e => `<button onclick="addNode('${e.type}')"><span class="icon">${e.icon}</span>${e.type === 'VideoSource' ? 'Video Source' : e.type === 'Output' ? 'Output' : e.type}</button>`).join('')}
    </div>
  `).join('');

  // Add AI-generated effects section
  if (typeof getGeneratedEffectDefs === 'function') {
    const genDefs = getGeneratedEffectDefs();
    if (genDefs.length > 0) {
      html += `<div class="cat-header" onclick="toggleCategory(this)"><span>${t('catAIGen')}</span><span class="arrow">▼</span></div>
      <div class="cat-body">
        ${genDefs.map(e => `<button onclick="addNode('${e.type}')"><span class="icon">${e.icon}</span>${e.type}<span class="gen-share" onclick="event.stopPropagation();shareEffect('${e.type}')" title="共享给其他用户">📤</span><span class="gen-del" onclick="event.stopPropagation();deleteGeneratedEffect('${e.type}')" title="删除此特效">×</span></button>`).join('')}
      </div>`;
    }
  }

  // Add shared effects section
  if (typeof getSharedEffects === 'function') {
    const shared = getSharedEffects();
    if (shared.length > 0) {
      html += `<div class="cat-header" onclick="toggleCategory(this)"><span>${t('catShared')}</span><span class="arrow">▼</span></div>
      <div class="cat-body">
        ${shared.map(s => `<button onclick="addNode('${s.type}')"><span class="icon">${s.icon}</span><span class="shared-info"><span class="shared-type">${s.type}</span><span class="shared-by">👤 ${s.sharedBy || '?'}</span></span>${typeof currentUser !== 'undefined' && currentUser === s.sharedBy ? `<span class="gen-del" onclick="event.stopPropagation();unshareEffect('${s.type}')" title="取消共享">×</span>` : ''}</button>`).join('')}
      </div>`;
    }
  }

  sidebar.innerHTML = html;
}

// ── Init ─────────────────────────────────────────────
function init() {
  // Check server availability (fire-and-forget)
  if (typeof API !== 'undefined') API.checkServer();

  // Apply i18n translations
  I18N.applyDOM();
  // Build sidebar from registered effects
  buildSidebar();

  // Restore cached project or create defaults
  const restored = typeof restoreCachedProject === 'function' && restoreCachedProject();
  if (!restored) {
    addNode('VideoSource');
    setTimeout(() => addNode('Output'), 50);
    setTimeout(() => {
      const src = nodes.find(n => n.type === 'VideoSource');
      const out = nodes.find(n => n.type === 'Output');
      if (src) { src.x = 120; src.y = 280; }
      if (out) { out.x = 580; out.y = 280; }
      renderAll();
    }, 100);
  } else {
    renderAll();
    autoSave();
  }

  // Initialize WebGL, precompile shaders, start render loop
  if (initWebGL(fxCanvas)) {
    precompileAllShaders();
    fxCanvas.width = 320;
    fxCanvas.height = 240;
    animFrameId = requestAnimationFrame(renderLoop);
  } else {
    addChatMsg('ai', t('noWebGL'));
  }

  // Video original resolution
  origVideo.addEventListener('loadedmetadata', () => {
    const vw = origVideo.videoWidth;
    const vh = origVideo.videoHeight;
    if (vw && vh) {
      document.getElementById('orig-res').textContent = vw + '×' + vh;
    }
  });

  // Enable drag & drop on video panels
  setupDragDrop();
  // Init timeline
  setupTimeline();
  // Init audio track
  setupAudioTrack();

  // Click video boxes to toggle play/pause
  document.getElementById('fx-box').addEventListener('click', () => {
    if (origVideo.src) {
      origVideo.paused ? origVideo.play().catch(() => {}) : origVideo.pause();
    }
  });
  document.getElementById('orig-box').addEventListener('click', () => {
    if (origVideo.src) {
      origVideo.paused ? origVideo.play().catch(() => {}) : origVideo.pause();
    }
  });
  document.getElementById('popup-fx').querySelector('.popup-body').addEventListener('click', () => {
    if (origVideo.src) {
      origVideo.paused ? origVideo.play().catch(() => {}) : origVideo.pause();
    }
  });
  document.getElementById('popup-orig').querySelector('.popup-body').addEventListener('click', () => {
    if (origVideo.src) {
      origVideo.paused ? origVideo.play().catch(() => {}) : origVideo.pause();
    }
  });
}

init();
