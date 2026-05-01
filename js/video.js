// ── Video panel, popups, export ──────────────────────

function loadLocalVideo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  origVideo.src = url;
  origVideo.load();
  addChatMsg('ai', `已加载本地视频: ${file.name}（${(file.size / 1024 / 1024).toFixed(1)} MB）。点击视频播放按钮开始播放。`);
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
      if (!file || !file.type.startsWith('video/')) { addChatMsg('ai', '请拖入视频文件。'); return; }
      const url = URL.createObjectURL(file);
      origVideo.src = url;
      origVideo.load();
      addChatMsg('ai', `已加载视频: ${file.name}（${(file.size / 1024 / 1024).toFixed(1)} MB）。`);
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
      popup.style.left = Math.max(30, (window.innerWidth - 640) / 2 + offsetX) + 'px';
      popup.style.top = Math.max(30, (window.innerHeight - 420) / 2) + 'px';
    }
    popup.style.width = '640px';
    popup.style.height = '400px';
    popup.classList.add('show');
  }
}

// ── Project export/import ────────────────────────────
function exportProject() {
  const genEffects = generatedEffectDefs.map(d => ({
    type: d.type, category: d.category, icon: d.icon, color: d.color,
    inputs: d.inputs, outputs: d.outputs, shaderName: d.shaderName,
    params: d.params, shader: d.shader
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
  addChatMsg('ai', '工程已导出。包含 ' + nodes.length + ' 个节点，' + connections.length + ' 条连线，' + genEffects.length + ' 个生成特效。');
}

function importProject(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const project = JSON.parse(e.target.result);
      if (!project.nodes || !project.connections) throw new Error('Invalid format');

      // Restore generated effects from project
      if (project.generatedEffects && project.generatedEffects.length > 0) {
        // Clear existing generated effects
        const all = EffectRegistry.all();
        generatedEffectDefs.forEach(d => {
          const idx = all.findIndex(e => e.type === d.type);
          if (idx >= 0) all.splice(idx, 1);
        });
        generatedEffectDefs.length = 0;

        // Register project's generated effects
        project.generatedEffects.forEach(def => {
          if (!def.type || !def.shader) return;
          if (EffectRegistry.nodeDefs()[def.type]) {
            // Already exists as built-in, skip
            const alreadyGen = generatedEffectDefs.find(d => d.type === def.type);
            if (alreadyGen) return;
          }
          EffectRegistry.register(def);
          if (typeof compileEffectShader === 'function' && glReady) {
            compileEffectShader(def.shaderName);
          }
          generatedEffectDefs.push(def);
          injectNodeCSS(def.type, def.color);
        });
        saveGeneratedEffects();
        buildSidebar();
      }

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
      if (project.videoSrc) { origVideo.src = project.videoSrc; origVideo.load(); }
      addChatMsg('ai', '工程已导入。恢复了 ' + nodes.length + ' 个节点，' + connections.length + ' 条连线，' + (project.generatedEffects ? project.generatedEffects.length : 0) + ' 个生成特效。');
    } catch (err) { addChatMsg('ai', '导入失败：文件格式不正确。' + (err.message ? ' (' + err.message + ')' : '')); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

// ── Video export ─────────────────────────────────────
let mediaRecorder = null;
let recordedChunks = [];
let exporting = false;

async function startExportVideo() {
  if (exporting) return;
  if (!origVideo.src || origVideo.readyState < 2) { addChatMsg('ai', '请先加载视频再导出。'); return; }
  if (!glReady) { addChatMsg('ai', 'WebGL 不可用，无法导出视频。'); return; }

  const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  let mimeType = '';
  for (const mt of mimeTypes) { if (MediaRecorder.isTypeSupported(mt)) { mimeType = mt; break; } }
  if (!mimeType) { addChatMsg('ai', '浏览器不支持视频编码，无法导出。'); return; }

  exporting = true;
  const btn = document.getElementById('btn-export-video');
  btn.textContent = '⏳ 导出中...';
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
    addChatMsg('ai', '导出完成！耗时 ' + ((performance.now() - startTime) / 1000).toFixed(1) + ' 秒，格式 ' + mimeType.split(';')[0]);
    btn.textContent = '🎥 导出视频';
    btn.style.background = '#b71c1c';
    btn.disabled = false;
    origVideo.pause();
  };

  const progressInterval = setInterval(() => {
    if (!exporting) { clearInterval(progressInterval); return; }
    const pct = origVideo.duration > 0 ? Math.round(origVideo.currentTime / origVideo.duration * 100) : 0;
    btn.textContent = '⏳ 导出中 ' + pct + '%';
  }, 500);

  const onEnded = () => { clearInterval(progressInterval); if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop(); };
  origVideo.addEventListener('ended', onEnded, { once: true });

  mediaRecorder.start();

  // Disable loop, seek to start, play through
  const wasLoop = origVideo.loop;
  origVideo.loop = false;
  addChatMsg('ai', '开始导出视频...（' + origVideo.duration.toFixed(1) + ' 秒）');
  origVideo.currentTime = 0;
  await origVideo.play().catch(() => {});

  const restoreState = () => { origVideo.loop = wasLoop; origVideo.muted = wasMuted; };
  origVideo.addEventListener('ended', restoreState, { once: true });
  mediaRecorder.addEventListener('stop', restoreState, { once: true });
}
