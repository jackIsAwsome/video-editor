// ── Video panel, popups, export ──────────────────────

function loadLocalVideo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  origVideo.src = url;
  origVideo.load();
  addChatMsg('ai', t('msgVideoLoadedLocal', { name: file.name, size: (file.size / 1024 / 1024).toFixed(1) }));
  scheduleAutoSave();
  event.target.value = '';
}

// ── Drag & drop ──────────────────────────────────────
function setupDragDrop() {
  document.querySelectorAll('.video-box').forEach(box => {
    box.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); box.style.boxShadow = 'inset 0 0 0 3px #e94560'; });
    box.addEventListener('dragleave', e => { e.preventDefault(); e.stopPropagation(); box.style.boxShadow = ''; });
    box.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      box.style.boxShadow = '';
      const file = e.dataTransfer.files[0];
      if (!file || !file.type.startsWith('video/')) { addChatMsg('ai', t('pleaseDropVideo')); return; }
      const url = URL.createObjectURL(file);
      origVideo.src = url;
      origVideo.load();
      addChatMsg('ai', t('msgVideoLoaded', { name: file.name, size: (file.size / 1024 / 1024).toFixed(1) }));
      scheduleAutoSave();
    });
  });
}

// ── Popup management ─────────────────────────────────
let popupDrag = null;

function isPopupOpen(which) {
  return document.getElementById('popup-' + which).classList.contains('show');
}

function startDragPopup(e, which) {
  if (e.target.tagName === 'BUTTON') return;
  const popup = document.getElementById('popup-' + which);
  popupDrag = { which, sx: e.clientX - popup.offsetLeft, sy: e.clientY - popup.offsetTop };
  e.preventDefault();
}

document.addEventListener('mousemove', e => {
  if (popupDrag) {
    const popup = document.getElementById('popup-' + popupDrag.which);
    popup.style.left = (e.clientX - popupDrag.sx) + 'px';
    popup.style.top = (e.clientY - popupDrag.sy) + 'px';
  }
});

document.addEventListener('mouseup', () => { popupDrag = null; });

function toggleEnlarge(which) {
  const popup = document.getElementById('popup-' + which);
  const body = popup.querySelector('.popup-body');
  const isOpen = popup.classList.contains('show');

  if (isOpen) {
    popup.classList.remove('show');
    if (which === 'orig') {
      origVideo.style.maxWidth = ''; origVideo.style.maxHeight = '';
      document.getElementById('orig-box').appendChild(origVideo);
    } else {
      fxCanvas.style.maxWidth = ''; fxCanvas.style.maxHeight = '';
      document.getElementById('fx-box').appendChild(fxCanvas);
    }
  } else {
    if (which === 'orig') {
      body.appendChild(origVideo);
      origVideo.style.maxWidth = '100%'; origVideo.style.maxHeight = '100%';
    } else {
      body.appendChild(fxCanvas);
      fxCanvas.style.maxWidth = '100%'; fxCanvas.style.maxHeight = '100%';
    }
    if (!popup.style.left) {
      const offsetX = which === 'fx' ? 60 : -60;
      popup.style.left = Math.max(30, (window.innerWidth - 900) / 2 + offsetX) + 'px';
      popup.style.top = Math.max(30, (window.innerHeight - 600) / 2) + 'px';
    }
    popup.style.width = '900px';
    popup.style.height = '580px';
    popup.classList.add('show');
  }
}

// ── New project ────────────────────────────────────
function newProject() {
  // Push undo state before clearing
  if (typeof pushUndo === 'function') pushUndo();
  // Clear node data
  nodes.length = 0;
  connections.length = 0;
  nextId = 1;
  // Clear generated effects
  if (typeof generatedEffectDefs !== 'undefined') {
    generatedEffectDefs.forEach(def => {
      EffectRegistry.unregister(def.type);
    });
    generatedEffectDefs.length = 0;
    if (typeof saveGeneratedEffects === 'function') saveGeneratedEffects();
  }
  // Keep current video (don't clear — user expects it to persist)
  // Clear cache
  localStorage.removeItem('cached_project');
  // Reset view
  if (typeof viewOffset !== 'undefined') { viewOffset.x = 0; viewOffset.y = 0; }
  if (typeof scale !== 'undefined') scale = 1;
  // Add defaults
  addNode('VideoSource');
  setTimeout(() => addNode('Output'), 50);
  setTimeout(() => {
    const src = nodes.find(n => n.type === 'VideoSource');
    const out = nodes.find(n => n.type === 'Output');
    if (src) { src.x = 120; src.y = 280; }
    if (out) { out.x = 580; out.y = 280; }
    renderAll();
  }, 100);
  if (typeof buildSidebar === 'function') buildSidebar();
  // Chat notification
  if (typeof addChatMsg === 'function') addChatMsg('ai', t('msgNewProject'));
}

// ── Project auto-save/restore ──────────────────────
let _cloudAutoSaveDisabled = false;
function autoSave() {
  try {
    const genEffects = typeof generatedEffectDefs !== 'undefined' ? generatedEffectDefs.map(d => ({
      type: d.type, category: d.category, icon: d.icon, color: d.color,
      inputs: d.inputs, outputs: d.outputs, shaderName: d.shaderName,
      params: d.params, shader: d.shader, renderSrc: d.renderSrc || null,
      vs: d.vs || null,
      geometry: d.geometry ? {
        vertices: Array.from(d.geometry.vertices || []),
        attributes: d.geometry.attributes,
        stride: d.geometry.stride,
        vertexCount: d.geometry.vertexCount,
        drawMode: d.geometry.drawMode
      } : null
    })) : [];
    const state = {
      version: 2,
      nodes: nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } })),
      connections: connections.map(c => ({ from: c.from, to: c.to })),
      nextId: nextId,
      videoSrc: origVideo.src || '',
      generatedEffects: genEffects,
      viewOffset: typeof viewOffset !== 'undefined' ? { x: viewOffset.x, y: viewOffset.y } : { x: 0, y: 0 },
      scale: typeof scale !== 'undefined' ? scale : 1
    };
    localStorage.setItem('cached_project', JSON.stringify(state));
    // Fire-and-forget cloud save (skip if 401 was received, or no token, or not logged in)
    if (!_cloudAutoSaveDisabled && typeof API !== 'undefined' && API.isServerAvailable() && API.getToken()) {
      API.saveProject('auto-save', state).then(r => {
        if (r._unauthorized) _cloudAutoSaveDisabled = true;
      }).catch(() => {});
    }
  } catch(e) {}
}

let _autoSaveTimer = 0;
function scheduleAutoSave() {
  clearTimeout(_autoSaveTimer);
  _autoSaveTimer = setTimeout(autoSave, 500);
}

window.addEventListener('beforeunload', () => { autoSave(); });

function restoreCachedProject() {
  try {
    const raw = localStorage.getItem('cached_project');
    if (!raw) return false;
    const state = JSON.parse(raw);
    if (!state.nodes || !state.connections) return false;

    // Restore generated effects FIRST (so types are registered before nodes reference them)
    if (state.generatedEffects && state.generatedEffects.length > 0 && typeof generatedEffectDefs !== 'undefined') {
      state.generatedEffects.forEach(def => {
        if (!def.type || !def.shader) return;
        if (EffectRegistry.nodeDefs()[def.type]) return;
        if (generatedEffectDefs.some(d => d.type === def.type)) return;
        try {
          EffectRegistry.register(def);
          if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
            compileEffectShader(def.shaderName);
          }
          generatedEffectDefs.push(def);
          if (typeof injectNodeCSS === 'function') injectNodeCSS(def.type, def.color);
        } catch (e) {
          console.warn('Restore effect failed:', def.type, e);
        }
      });
      if (typeof saveGeneratedEffects === 'function') saveGeneratedEffects();
      if (typeof buildSidebar === 'function') buildSidebar();
    }

    // Restore nodes (now that generated effects are registered)
    if (typeof pushUndo === 'function') pushUndo();
    nodes.length = 0;
    connections.length = 0;
    nextId = state.nextId || 1;

    const defs = EffectRegistry.nodeDefs();
    state.nodes.forEach(n => {
      if (!defs[n.type]) return;
      nodes.push({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } });
    });
    state.connections.forEach(c => {
      connections.push({ from: c.from, to: c.to });
    });

    if (state.videoSrc && !origVideo.src) {
      origVideo.src = state.videoSrc;
      origVideo.load();
    }

    if (typeof viewOffset !== 'undefined' && state.viewOffset) {
      viewOffset.x = state.viewOffset.x || 0;
      viewOffset.y = state.viewOffset.y || 0;
    }
    if (typeof scale !== 'undefined' && state.scale != null) {
      scale = state.scale;
    }

    return true;
  } catch(e) {
    return false;
  }
}

// ── Project export/import ────────────────────────────
function exportProject() {
  const genEffects = generatedEffectDefs.map(d => ({
    type: d.type, category: d.category, icon: d.icon, color: d.color,
    inputs: d.inputs, outputs: d.outputs, shaderName: d.shaderName,
    params: d.params, shader: d.shader, renderSrc: d.renderSrc || null,
    vs: d.vs || null,
    geometry: d.geometry ? {
      vertices: Array.from(d.geometry.vertices || []),
      attributes: d.geometry.attributes,
      stride: d.geometry.stride,
      vertexCount: d.geometry.vertexCount,
      drawMode: d.geometry.drawMode
    } : null
  }));
  const project = {
    version: 2,
    nodes: nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } })),
    connections: connections.map(c => ({ from: c.from, to: c.to })),
    nextId: nextId,
    videoSrc: origVideo.src || '',
    generatedEffects: genEffects
  };
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'video-effects-project-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  addChatMsg('ai', t('msgProjectExported', { nodes: nodes.length, conns: connections.length, effects: genEffects.length }));
}

function importProject(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const project = JSON.parse(e.target.result);
      if (!project.nodes || !project.connections) throw new Error('Invalid format');

      // Restore generated effects from project, ask for conflicts
      if (project.generatedEffects && project.generatedEffects.length > 0) {
        let imported = 0, skipped = 0, replaced = 0;

        project.generatedEffects.forEach(def => {
          if (!def.type || !def.shader) return;

          const existingIdx = generatedEffectDefs.findIndex(d => d.type === def.type);
          if (existingIdx >= 0) {
            const sameShader = generatedEffectDefs[existingIdx].shader === def.shader;
            if (sameShader) { skipped++; return; }
            const replace = confirm(t('msgEffectConflict', { type: def.type }));
            if (!replace) { skipped++; return; }
            // Remove old version
            EffectRegistry.unregister(def.type);
            generatedEffectDefs.splice(existingIdx, 1);
            replaced++;
          }

          EffectRegistry.register(def);
          if (typeof compileEffectShader === 'function') {
            compileEffectShader(def.shaderName);
          }
          generatedEffectDefs.push(def);
          injectNodeCSS(def.type, def.color);
          imported++;
        });

        saveGeneratedEffects();
        buildSidebar();

        let msg = t('msgImportEffects', { n: imported });
        if (replaced > 0) msg += '，' + t('msgImportReplaced', { n: replaced });
        if (skipped > 0) msg += '，' + t('msgImportSkipped', { n: skipped });
        addChatMsg('ai', msg);
      }

      if (typeof pushUndo === 'function') pushUndo();
      nodes = [];
      connections = [];
      nextId = project.nextId || 1;
      const defs = EffectRegistry.nodeDefs();
      project.nodes.forEach(n => {
        if (!defs[n.type]) return;
        nodes.push({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } });
      });
      project.connections.forEach(c => { connections.push({ from: c.from, to: c.to }); });
      renderAll();
      if (project.videoSrc && !origVideo.src) { origVideo.src = project.videoSrc; origVideo.load(); }
      addChatMsg('ai', t('msgProjectImported', { nodes: nodes.length, conns: connections.length }));
    } catch (err) { addChatMsg('ai', t('importFailed') + (err.message ? ' (' + err.message + ')' : '')); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ── Cloud save/load ──────────────────────────────────

async function saveToCloud() {
  if (typeof API === 'undefined') {
    addChatMsg('ai', t('msgServerUnavailable'));
    return;
  }
  if (!currentUser) {
    addChatMsg('ai', t('msgNeedLoginCloud'));
    return;
  }
  const name = prompt(t('msgCloudSaveName') || '输入工程名称:', 'My Project');
  if (!name) return;
  const genEffects = generatedEffectDefs.map(d => ({
    type: d.type, category: d.category, icon: d.icon, color: d.color,
    inputs: d.inputs, outputs: d.outputs, shaderName: d.shaderName,
    params: d.params, shader: d.shader, renderSrc: d.renderSrc || null,
    vs: d.vs || null,
    geometry: d.geometry ? {
      vertices: Array.from(d.geometry.vertices || []),
      attributes: d.geometry.attributes,
      stride: d.geometry.stride,
      vertexCount: d.geometry.vertexCount,
      drawMode: d.geometry.drawMode
    } : null
  }));
  const state = {
    version: 2,
    nodes: nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } })),
    connections: connections.map(c => ({ from: c.from, to: c.to })),
    nextId: nextId,
    videoSrc: origVideo.src || '',
    generatedEffects: genEffects,
    viewOffset: typeof viewOffset !== 'undefined' ? { x: viewOffset.x, y: viewOffset.y } : { x: 0, y: 0 },
    scale: typeof scale !== 'undefined' ? scale : 1
  };
  const result = await API.saveProject(name, state);
  if (result._offline) {
    addChatMsg('ai', t('msgServerUnavailable'));
    return;
  }
  if (result._unauthorized) {
    addChatMsg('ai', t('msgNeedReLogin'));
    return;
  }
  if (result.ok) {
    addChatMsg('ai', t('msgCloudSaved', { name: name }));
  } else {
    addChatMsg('ai', t('msgCloudSaveFailed') + ': ' + (result.msg || ''));
  }
}

async function loadFromCloud() {
  if (typeof API === 'undefined') {
    addChatMsg('ai', t('msgServerUnavailable'));
    return;
  }
  if (!currentUser) {
    addChatMsg('ai', t('msgNeedLoginCloud'));
    return;
  }
  const result = await API.listProjects();
  if (result._offline) {
    addChatMsg('ai', t('msgServerUnavailable'));
    return;
  }
  if (!result.ok) {
    addChatMsg('ai', t('msgCloudLoadFailed') + ': ' + (result.msg || ''));
    return;
  }
  if (!result.projects || result.projects.length === 0) {
    addChatMsg('ai', t('msgNoCloudProjects'));
    return;
  }

  // Show project list in chat
  let msg = t('msgCloudProjectList') + ':\n';
  result.projects.forEach((p, i) => {
    msg += `  ${i + 1}. ${p.name} (${p.updated_at})\n`;
  });
  msg += '\n' + t('msgCloudLoadPrompt');

  // Ask which to load
  const idx = parseInt(prompt(msg, '1'));
  if (isNaN(idx) || idx < 1 || idx > result.projects.length) return;

  const loadResult = await API.getProject(result.projects[idx - 1].id);
  if (!loadResult.ok) {
    addChatMsg('ai', t('msgCloudLoadFailed') + ': ' + (loadResult.msg || ''));
    return;
  }

  const project = loadResult.project.data;
  if (!project.nodes || !project.connections) {
    addChatMsg('ai', t('importFailed'));
    return;
  }

  restoreProjectData(project);
  addChatMsg('ai', t('msgProjectImported', { nodes: nodes.length, conns: connections.length }));
}

function restoreProjectData(project) {
  // Restore generated effects FIRST (so their types are in EffectRegistry before nodes reference them)
  if (project.generatedEffects && project.generatedEffects.length > 0) {
    project.generatedEffects.forEach(def => {
      if (!def.type || !def.shader) return;
      // Skip built-in effects (cannot overwrite)
      if (EffectRegistry.nodeDefs()[def.type] && !generatedEffectDefs.some(d => d.type === def.type)) return;
      try {
        // Update existing generated effect, or register new one
        const genIdx = generatedEffectDefs.findIndex(d => d.type === def.type);
        if (genIdx >= 0) {
          const all = EffectRegistry.all();
          const oldIdx = all.findIndex(e => e.type === def.type);
          if (oldIdx >= 0) all.splice(oldIdx, 1);
          generatedEffectDefs.splice(genIdx, 1);
        }
        EffectRegistry.register(def);
        if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
          compileEffectShader(def.shaderName, true);
        }
        generatedEffectDefs.push(def);
        if (typeof injectNodeCSS === 'function') injectNodeCSS(def.type, def.color);
        if (typeof nodes !== 'undefined') {
          nodes.filter(n => n.type === def.type).forEach(node => {
            const newParams = {};
            (def.params || []).forEach(p => {
              newParams[p.name] = (node.params[p.name] !== undefined) ? node.params[p.name] : p.default;
            });
            node.params = newParams;
          });
        }
      } catch (e) {
        console.warn('Cloud load effect failed:', def.type, e);
      }
    });
    if (typeof saveGeneratedEffects === 'function') saveGeneratedEffects();
    if (typeof buildSidebar === 'function') buildSidebar();
  }

  // Restore nodes (now that generated effects are registered)
  if (typeof pushUndo === 'function') pushUndo();
  nodes.length = 0;
  connections.length = 0;
  nextId = project.nextId || 1;

  const defs = EffectRegistry.nodeDefs();
  project.nodes.forEach(n => {
    if (!defs[n.type]) return;
    nodes.push({ id: n.id, type: n.type, x: n.x, y: n.y, params: { ...n.params } });
  });
  project.connections.forEach(c => {
    connections.push({ from: c.from, to: c.to });
  });

  // Restore viewport state
  if (typeof viewOffset !== 'undefined' && project.viewOffset) {
    viewOffset.x = project.viewOffset.x || 0;
    viewOffset.y = project.viewOffset.y || 0;
  }
  if (typeof scale !== 'undefined' && project.scale != null) {
    scale = project.scale;
  }

  if (project.videoSrc && !origVideo.src) {
    origVideo.src = project.videoSrc;
    origVideo.load();
  }

  renderAll();
  autoSave();
  // Reconcile server IDs for restored generated effects
  if (typeof syncEffectsAfterLogin === 'function') syncEffectsAfterLogin();
}

let _cloudProjects = [];
let _pendingDeleteId = null;

function showCloudManage() {
  const modal = document.getElementById('cloud-manage-modal');
  if (modal) modal.style.display = 'flex';
  refreshCloudProjectList();
}

function closeCloudManage() {
  const modal = document.getElementById('cloud-manage-modal');
  if (modal) modal.style.display = 'none';
}

function closeCloudDeleteConfirm() {
  const modal = document.getElementById('cloud-delete-modal');
  if (modal) modal.style.display = 'none';
  _pendingDeleteId = null;
}

async function refreshCloudProjectList() {
  const listEl = document.getElementById('cm-project-list');
  if (!listEl) return;

  if (typeof API === 'undefined' || !currentUser) {
    listEl.innerHTML = '<div class="cm-empty">' + t('msgNeedLoginCloud') + '</div>';
    return;
  }

  listEl.innerHTML = '<div class="cm-loading">加载中...</div>';

  const result = await API.listProjects();
  if (result._offline || !result.ok) {
    listEl.innerHTML = '<div class="cm-empty">' + (result._offline ? t('msgServerUnavailable') : t('msgCloudLoadFailed') + ': ' + (result.msg || '')) + '</div>';
    return;
  }
  if (!result.projects || result.projects.length === 0) {
    listEl.innerHTML = '<div class="cm-empty">' + t('msgNoCloudProjects') + '</div>';
    _cloudProjects = [];
    return;
  }

  _cloudProjects = result.projects;
  let html = '';
  result.projects.forEach(p => {
    html += '<div class="cm-project-item">' +
      '<div class="cm-project-info">' +
        '<div class="cm-project-name">' + escHtml(p.name) + '</div>' +
        '<div class="cm-project-time">' + escHtml(p.updated_at || '') + '</div>' +
      '</div>' +
      '<div class="cm-project-actions">' +
        '<button class="cm-btn-load" onclick="cloudLoadProject(' + p.id + ')">加载</button>' +
        '<button class="cm-btn-del" onclick="askDeleteProject(' + p.id + ')">删除</button>' +
      '</div>' +
    '</div>';
  });
  listEl.innerHTML = html;
}

function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

async function cloudLoadProject(id) {
  const loadResult = await API.getProject(id);
  if (!loadResult.ok) {
    addChatMsg('ai', t('msgCloudLoadFailed') + ': ' + (loadResult.msg || ''));
    return;
  }
  const project = loadResult.project.data;
  if (!project.nodes || !project.connections) {
    addChatMsg('ai', t('importFailed'));
    return;
  }
  restoreProjectData(project);
  addChatMsg('ai', t('msgProjectImported', { nodes: nodes.length, conns: connections.length }));
  closeCloudManage();
}

function askDeleteProject(id) {
  const project = _cloudProjects.find(p => p.id === id);
  if (!project) return;
  _pendingDeleteId = id;
  const msgEl = document.getElementById('cm-delete-msg');
  if (msgEl) {
    msgEl.textContent = '确定要删除云端工程「' + project.name + '」吗？此操作不可撤销。';
  }
  const modal = document.getElementById('cloud-delete-modal');
  if (modal) modal.style.display = 'flex';
}

async function confirmCloudDelete() {
  if (!_pendingDeleteId) return;
  const id = _pendingDeleteId;
  const project = _cloudProjects.find(p => p.id === id);
  const projectName = project ? project.name : ('#' + id);
  closeCloudDeleteConfirm();
  _pendingDeleteId = null;

  // Use raw fetch to bypass _fetch wrapper, for reliable DELETE debugging
  const baseUrl = (location.protocol === 'file:') ? 'http://localhost:8000' : location.origin;
  const url = baseUrl + '/api/projects/' + id;
  const headers = {};
  if (typeof API !== 'undefined' && API.getToken()) {
    headers['Authorization'] = 'Bearer ' + API.getToken();
  }
  console.log('DELETE ' + url);

  try {
    const resp = await fetch(url, { method: 'DELETE', headers });
    console.log('DELETE response status:', resp.status);
    const data = await resp.json();
    console.log('DELETE response body:', JSON.stringify(data));

    if (resp.ok) {
      // Verify by re-fetching from server
      try {
        const vResp = await fetch(baseUrl + '/api/projects', { headers });
        if (vResp.ok) {
          const vData = await vResp.json();
          const stillThere = vData.projects && vData.projects.find(p => p.id === id);
          if (stillThere) {
            addChatMsg('ai', '⚠️ 删除失败：服务器返回成功但工程仍在列表中。ID=' + id + ' 状态码=' + resp.status + ' 响应=' + JSON.stringify(data));
            _cloudProjects = vData.projects || [];
            refreshCloudProjectList();
            return;
          }
        }
      } catch (ve) {
        console.warn('Delete verify fetch failed:', ve);
      }
      addChatMsg('ai', t('cloudDeleted', { name: projectName }));
      _cloudProjects = _cloudProjects.filter(p => p.id !== id);
      refreshCloudProjectList();
    } else if (resp.status === 401) {
      addChatMsg('ai', t('cloudDeleteFailed') + ': ' + t('msgNeedReLogin'));
    } else if (resp.status === 404) {
      addChatMsg('ai', t('cloudDeleteFailed') + ': 工程不存在（可能已被删除）');
      // Refresh list anyway since our local state may be stale
      _cloudProjects = _cloudProjects.filter(p => p.id !== id);
      refreshCloudProjectList();
    } else {
      addChatMsg('ai', t('cloudDeleteFailed') + ': HTTP ' + resp.status + ' ' + (data.detail || ''));
    }
  } catch (e) {
    console.error('DELETE fetch error:', e);
    addChatMsg('ai', t('cloudDeleteFailed') + ': ' + (e.message || '网络错误'));
  }
}

// Backward-compatible entry point for the button
function manageCloudProjects() {
  showCloudManage();
}

// ── Timeline ───────────────────────────────────────
function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

function updateTimeline() {
  const playhead = document.getElementById('tl-playhead');
  if (!origVideo.src || !origVideo.duration) {
    playhead.style.left = '0px';
    drawRuler();
    return;
  }
  const tracks = document.getElementById('tl-tracks');
  const w = tracks.clientWidth;
  const pct = origVideo.currentTime / origVideo.duration;
  playhead.style.left = (pct * w) + 'px';
  drawRuler();
}

function pickTickInterval(duration, pxPerSec) {
  const minPx = 50;
  const candidates = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  for (const c of candidates) {
    if (c * pxPerSec >= minPx) return { major: c, minor: c / (c >= 10 ? 2 : c >= 2 ? 2 : 2) };
  }
  return { major: 600, minor: 60 };
}

function drawRuler() {
  const canvas = document.getElementById('tl-ruler-canvas');
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  if (canvas.width !== rect.width || canvas.height !== rect.height) {
    canvas.width = rect.width;
    canvas.height = rect.height;
  }
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, w, h);

  if (!origVideo.duration) return;

  const duration = origVideo.duration;
  const pxPerSec = w / duration;
  const { major, minor } = pickTickInterval(duration, pxPerSec);

  // Minor ticks
  ctx.strokeStyle = '#2a2a3a';
  ctx.lineWidth = 1;
  for (let t = 0; t <= duration + minor / 2; t += minor) {
    const x = Math.min(t, duration) * pxPerSec;
    ctx.beginPath();
    ctx.moveTo(x, h - 4);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Major ticks + labels
  ctx.strokeStyle = '#555';
  ctx.fillStyle = '#9090a0';
  ctx.font = '9px Consolas, monospace';
  ctx.textBaseline = 'middle';
  for (let t = 0; t <= duration + major / 2; t += major) {
    const x = Math.min(t, duration) * pxPerSec;
    ctx.beginPath();
    ctx.moveTo(x, h - 9);
    ctx.lineTo(x, h);
    ctx.stroke();
    const label = fmtTime(Math.min(t, duration));
    const tx = Math.max(2, Math.min(w - ctx.measureText(label).width - 2, x + 2));
    ctx.fillText(label, tx, 5);
  }

  // Playhead triangle
  const pct = duration > 0 ? origVideo.currentTime / duration : 0;
  const px = pct * w;
  ctx.fillStyle = '#e94560';
  ctx.beginPath();
  ctx.moveTo(px - 4, 0);
  ctx.lineTo(px + 4, 0);
  ctx.lineTo(px, 7);
  ctx.closePath();
  ctx.fill();
}

function startSeek(e) {
  applySeek(e);
  const tracks = document.getElementById('tl-tracks');
  tracks.classList.add('seeking');

  function onMove(ev) { applySeek(ev); }
  function onUp(ev) {
    applySeek(ev);
    tracks.classList.remove('seeking');
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

function applySeek(e) {
  if (!origVideo.duration) return;
  const canvas = document.getElementById('tl-audio-canvas');
  const rect = canvas.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  origVideo.currentTime = pct * origVideo.duration;
  updateTimeline();
}

function setupTimeline() {
  document.getElementById('tl-ruler-canvas').addEventListener('mousedown', startSeek);
  origVideo.addEventListener('timeupdate', updateTimeline);
  origVideo.addEventListener('play', updateTimeline);
  origVideo.addEventListener('pause', updateTimeline);
  origVideo.addEventListener('loadedmetadata', updateTimeline);
  origVideo.addEventListener('loadeddata', updateTimeline);
  origVideo.addEventListener('seeked', updateTimeline);
  updateTimeline();
  window.addEventListener('resize', () => { drawRuler(); drawWaveform(); });
}

// ── Audio waveform ──────────────────────────────────
let audioCtx = null;
let audioSource = null;
let waveformPeaks = null;

function setupAudioTrack() {
  origVideo.addEventListener('loadedmetadata', initAudioContext);
}

function initAudioContext() {
  if (audioCtx) {
    computeWaveform();
    return;
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    audioSource = audioCtx.createMediaElementSource(origVideo);
    audioSource.connect(audioCtx.destination);
    computeWaveform();
  } catch (e) {}
}

async function computeWaveform() {
  waveformPeaks = null;
  try {
    const response = await fetch(origVideo.src);
    const arrayBuffer = await response.arrayBuffer();
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
    const data = audioBuffer.getChannelData(0);

    const bucketCount = 600;
    const samplesPerBucket = Math.floor(data.length / bucketCount);
    if (samplesPerBucket < 1) return;

    waveformPeaks = [];
    let globalMax = 0;
    for (let i = 0; i < bucketCount; i++) {
      let min = 1, max = -1;
      const start = i * samplesPerBucket;
      const end = start + samplesPerBucket;
      for (let j = start; j < end; j++) {
        if (data[j] < min) min = data[j];
        if (data[j] > max) max = data[j];
      }
      if (-min > globalMax) globalMax = -min;
      if (max > globalMax) globalMax = max;
      waveformPeaks.push({ min, max });
    }
    // Normalize so the loudest peak fills the track
    if (globalMax > 0.001) {
      const scale = 1 / globalMax;
      for (const p of waveformPeaks) {
        p.min *= scale;
        p.max *= scale;
      }
    }
  } catch (e) {
    waveformPeaks = null;
  }
  drawWaveform();
}

function drawWaveform() {
  const canvas = document.getElementById('tl-audio-canvas');
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  if (canvas.width !== rect.width || canvas.height !== rect.height) {
    canvas.width = rect.width;
    canvas.height = rect.height;
  }
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  // Background
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  if (!waveformPeaks) return;

  // Center line
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  // Waveform (mirrored peaks)
  const sliceW = w / waveformPeaks.length;
  const halfH = h / 2;
  ctx.fillStyle = 'rgba(233, 68, 96, 0.5)';
  ctx.strokeStyle = 'rgba(233, 68, 96, 0.7)';
  ctx.lineWidth = 0.5;

  ctx.beginPath();
  ctx.moveTo(0, halfH);
  for (let i = 0; i < waveformPeaks.length; i++) {
    const y = halfH - waveformPeaks[i].max * halfH;
    ctx.lineTo(i * sliceW, y);
  }
  for (let i = waveformPeaks.length - 1; i >= 0; i--) {
    const y = halfH - waveformPeaks[i].min * halfH;
    ctx.lineTo(i * sliceW, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// ── Video export ─────────────────────────────────────
let mediaRecorder = null;
let recordedChunks = [];
let exporting = false;

async function startExportVideo() {
  if (exporting) return;
  if (!origVideo.src || origVideo.readyState < 2) { addChatMsg('ai', t('noVideo')); return; }
  if (!glReady) { addChatMsg('ai', t('noWebGL')); return; }

  const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  let mimeType = '';
  for (const mt of mimeTypes) { if (MediaRecorder.isTypeSupported(mt)) { mimeType = mt; break; } }
  if (!mimeType) { addChatMsg('ai', t('noEncoder')); return; }

  exporting = true;
  const btn = document.getElementById('btn-export-video');
  btn.textContent = t('exportVideoProgress') + '...';
  btn.style.background = '#e65100';
  btn.disabled = true;

  const fps = 30;
  const canvasStream = fxCanvas.captureStream(fps);

  // Mix in audio
  const wasMuted = origVideo.muted;
  origVideo.muted = false;
  try {
    const audioStream = origVideo.captureStream();
    const audioTrack = audioStream.getAudioTracks()[0];
    if (audioTrack) canvasStream.addTrack(audioTrack);
  } catch (e) {}

  recordedChunks = [];
  const startTime = performance.now();
  mediaRecorder = new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 8000000 });
  mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
  mediaRecorder.onstop = () => {
    exporting = false;
    const blob = new Blob(recordedChunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'video-effects-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-') + '.webm';
    a.click();
    URL.revokeObjectURL(url);
    addChatMsg('ai', t('msgExportDone', { sec: ((performance.now() - startTime) / 1000).toFixed(1), fmt: mimeType.split(';')[0] }));
    btn.textContent = '🎥 ' + t('exportVideo');
    btn.style.background = '#b71c1c';
    btn.disabled = false;
    origVideo.pause();
  };

  const progressInterval = setInterval(() => {
    if (!exporting) { clearInterval(progressInterval); return; }
    const pct = origVideo.duration > 0 ? Math.round(origVideo.currentTime / origVideo.duration * 100) : 0;
    btn.textContent = t('msgExportProgress', { pct: pct });
  }, 500);

  const onEnded = () => { clearInterval(progressInterval); if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop(); };
  origVideo.addEventListener('ended', onEnded, { once: true });

  mediaRecorder.start();

  // Disable loop, seek to start, play through
  const wasLoop = origVideo.loop;
  origVideo.loop = false;
  addChatMsg('ai', t('msgExportStart', { dur: origVideo.duration.toFixed(1) }));
  origVideo.currentTime = 0;
  await origVideo.play().catch(() => {});

  const restoreState = () => { origVideo.loop = wasLoop; origVideo.muted = wasMuted; };
  origVideo.addEventListener('ended', restoreState, { once: true });
  mediaRecorder.addEventListener('stop', restoreState, { once: true });
}
