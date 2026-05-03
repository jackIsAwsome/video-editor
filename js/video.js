// ── Video panel, popups, export ──────────────────────

function loadLocalVideo(event) {
  const file = event.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  origVideo.src = url;
  origVideo.load();
  addChatMsg('ai', t('msgVideoLoadedLocal', { name: file.name, size: (file.size / 1024 / 1024).toFixed(1) }));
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

// ── Timeline ───────────────────────────────────────
function togglePlayPause() {
  if (!origVideo.src) return;
  if (origVideo.paused) {
    origVideo.play().catch(() => {});
  } else {
    origVideo.pause();
  }
}

function updateTimeline() {
  const btn = document.getElementById('btn-playpause');
  const cur = document.getElementById('time-current');
  const dur = document.getElementById('time-duration');
  const prog = document.getElementById('seek-progress');
  const thumb = document.getElementById('seek-thumb');
  const buf = document.getElementById('seek-buffered');

  if (!origVideo.src || !origVideo.duration) {
    cur.textContent = '00:00';
    dur.textContent = '00:00';
    prog.style.width = '0%';
    thumb.style.left = '0%';
    buf.style.width = '0%';
    btn.textContent = '▶';
    btn.classList.remove('playing');
    return;
  }

  const fmt = (s) => {
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
  };

  cur.textContent = fmt(origVideo.currentTime);
  dur.textContent = fmt(origVideo.duration);

  const pct = origVideo.duration > 0 ? (origVideo.currentTime / origVideo.duration) * 100 : 0;
  prog.style.width = pct + '%';
  thumb.style.left = pct + '%';

  // Buffered
  if (origVideo.buffered.length > 0) {
    const bufEnd = origVideo.buffered.end(origVideo.buffered.length - 1);
    const bufPct = origVideo.duration > 0 ? (bufEnd / origVideo.duration) * 100 : 0;
    buf.style.width = bufPct + '%';
  }

  btn.textContent = origVideo.paused ? '▶' : '⏸';
  if (origVideo.paused) btn.classList.remove('playing');
  else btn.classList.add('playing');
}

function startSeek(e) {
  const bar = document.getElementById('seek-bar');
  bar.classList.add('seeking');
  applySeek(e);

  function onMove(ev) { applySeek(ev); }
  function onUp(ev) {
    applySeek(ev);
    bar.classList.remove('seeking');
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  }
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

function applySeek(e) {
  if (!origVideo.duration) return;
  const bar = document.getElementById('seek-bar');
  const rect = bar.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  origVideo.currentTime = pct * origVideo.duration;
  updateTimeline();
}

function setupTimeline() {
  origVideo.addEventListener('timeupdate', updateTimeline);
  origVideo.addEventListener('play', updateTimeline);
  origVideo.addEventListener('pause', updateTimeline);
  origVideo.addEventListener('loadedmetadata', updateTimeline);
  origVideo.addEventListener('loadeddata', updateTimeline);
  origVideo.addEventListener('seeked', updateTimeline);
  updateTimeline();
}

// ── Audio track ─────────────────────────────────────
let audioCtx = null;
let audioSource = null;
let audioAnalyser = null;
let waveformAnimId = null;

function setupAudioTrack() {
  updateMuteUI();
  origVideo.addEventListener('volumechange', () => {
    document.getElementById('volume-slider').value = Math.round(origVideo.volume * 100);
    updateMuteUI();
  });
  origVideo.addEventListener('loadedmetadata', initAudioContext);
}

function initAudioContext() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    audioSource = audioCtx.createMediaElementSource(origVideo);
    audioAnalyser = audioCtx.createAnalyser();
    audioAnalyser.fftSize = 256;
    audioAnalyser.smoothingTimeConstant = 0.7;
    audioSource.connect(audioAnalyser);
    audioAnalyser.connect(audioCtx.destination);
    drawWaveform();
  } catch (e) {}
}

function toggleMute() {
  if (!origVideo.src) return;
  origVideo.muted = !origVideo.muted;
  updateMuteUI();
}

function updateMuteUI() {
  const btn = document.getElementById('btn-mute');
  if (!origVideo.src) {
    btn.textContent = '🔇';
    btn.classList.add('muted');
    return;
  }
  if (origVideo.muted) {
    btn.textContent = '🔇';
    btn.classList.add('muted');
  } else {
    btn.textContent = '🔊';
    btn.classList.remove('muted');
  }
}

function updateVolume(val) {
  if (!origVideo.src) return;
  origVideo.volume = val / 100;
  origVideo.muted = false;
  updateMuteUI();
}

function drawWaveform() {
  if (!audioAnalyser || !audioCtx) return;
  const canvas = document.getElementById('audio-waveform');
  const ctx = canvas.getContext('2d');

  function draw() {
    waveformAnimId = requestAnimationFrame(draw);

    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    if (w <= 0 || h <= 0 || canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const bufferLength = audioAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    audioAnalyser.getByteFrequencyData(dataArray);

    ctx.fillStyle = '#111';
    ctx.fillRect(0, 0, w, h);

    const barWidth = (w / bufferLength) * 2.2;
    let x = 0;
    for (let i = 0; i < bufferLength; i++) {
      const barHeight = (dataArray[i] / 255) * h;
      const alpha = origVideo.muted ? 0.2 : 0.75;
      ctx.fillStyle = `rgba(233, 68, 96, ${alpha})`;
      ctx.fillRect(x, h - barHeight, Math.max(barWidth - 1, 1), barHeight);
      x += barWidth;
    }
  }

  draw();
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
