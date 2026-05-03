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
function fmtTime(s) {
  const m = Math.floor(s / 60), sec = Math.floor(s % 60);
  return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
}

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
  const playhead = document.getElementById('tl-playhead');

  if (!origVideo.src || !origVideo.duration) {
    cur.textContent = '00:00';
    dur.textContent = '00:00';
    playhead.style.left = '28px';
    btn.textContent = '▶';
    btn.classList.remove('playing');
    drawRuler();
    drawVideoTrack();
    return;
  }

  cur.textContent = fmtTime(origVideo.currentTime);
  dur.textContent = fmtTime(origVideo.duration);

  // Playhead position
  const labelW = 28;
  const tracks = document.getElementById('tl-tracks');
  const canvasW = tracks.clientWidth - labelW;
  const pct = origVideo.duration > 0 ? origVideo.currentTime / origVideo.duration : 0;
  playhead.style.left = (labelW + pct * canvasW) + 'px';

  // Button state
  btn.textContent = origVideo.paused ? '▶' : '⏸';
  if (origVideo.paused) btn.classList.remove('playing');
  else btn.classList.add('playing');

  drawRuler();
  drawVideoTrack();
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
    ctx.moveTo(x, h - 5);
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
    ctx.moveTo(x, h - 11);
    ctx.lineTo(x, h);
    ctx.stroke();
    const label = fmtTime(Math.min(t, duration));
    const tx = Math.max(3, Math.min(w - ctx.measureText(label).width - 3, x + 3));
    ctx.fillText(label, tx, 7);
  }

  // Playhead triangle
  const pct = duration > 0 ? origVideo.currentTime / duration : 0;
  const px = pct * w;
  ctx.fillStyle = '#e94560';
  ctx.beginPath();
  ctx.moveTo(px - 5, 0);
  ctx.lineTo(px + 5, 0);
  ctx.lineTo(px, 9);
  ctx.closePath();
  ctx.fill();
}

function drawVideoTrack() {
  const canvas = document.getElementById('tl-video-canvas');
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  if (canvas.width !== rect.width || canvas.height !== rect.height) {
    canvas.width = rect.width;
    canvas.height = rect.height;
  }
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;

  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, w, h);

  if (!origVideo.duration) return;

  const barY = 8;
  const barH = h - 16;

  // Clip bar background
  ctx.fillStyle = '#1b3a1b';
  ctx.beginPath();
  ctx.roundRect(0, barY, w, barH, 3);
  ctx.fill();

  // Buffered
  if (origVideo.buffered.length > 0) {
    const bufEnd = origVideo.buffered.end(origVideo.buffered.length - 1);
    const bufW = (bufEnd / origVideo.duration) * w;
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.roundRect(0, barY, bufW, barH, 3);
    ctx.fill();
  }

  // Progress
  const progW = (origVideo.currentTime / origVideo.duration) * w;
  if (progW > 0) {
    ctx.fillStyle = 'rgba(76,175,80,0.35)';
    ctx.beginPath();
    ctx.roundRect(0, barY, progW, barH, 3);
    ctx.fill();
  }

  // Playhead line on video track
  ctx.strokeStyle = '#e94560';
  ctx.lineWidth = 1;
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(progW, 0);
  ctx.lineTo(progW, h);
  ctx.stroke();
  ctx.setLineDash([]);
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
  const canvas = document.getElementById('tl-video-canvas');
  const rect = canvas.getBoundingClientRect();
  const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  origVideo.currentTime = pct * origVideo.duration;
  updateTimeline();
}

function setupTimeline() {
  // Ruler canvas click → seek
  document.getElementById('tl-ruler-canvas').addEventListener('mousedown', startSeek);
  // Video events → update
  origVideo.addEventListener('timeupdate', updateTimeline);
  origVideo.addEventListener('play', updateTimeline);
  origVideo.addEventListener('pause', updateTimeline);
  origVideo.addEventListener('loadedmetadata', updateTimeline);
  origVideo.addEventListener('loadeddata', updateTimeline);
  origVideo.addEventListener('seeked', updateTimeline);
  updateTimeline();
  // Handle resize
  window.addEventListener('resize', () => { drawRuler(); drawVideoTrack(); });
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
  const canvas = document.getElementById('tl-audio-canvas');
  const ctx = canvas.getContext('2d');

  function draw() {
    waveformAnimId = requestAnimationFrame(draw);

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    if (canvas.width !== rect.width || canvas.height !== rect.height) {
      canvas.width = rect.width;
      canvas.height = rect.height;
    }
    const w = canvas.width;
    const h = canvas.height;

    const bufferLength = audioAnalyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    audioAnalyser.getByteFrequencyData(dataArray);

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, w, h);

    const barW = (w / bufferLength) * 2.0;
    const alpha = origVideo.muted ? 0.15 : 0.65;
    let x = 0;
    for (let i = 0; i < bufferLength; i++) {
      const barH = (dataArray[i] / 255) * h;
      ctx.fillStyle = `rgba(233,68,96,${alpha})`;
      ctx.fillRect(x, h - barH, Math.max(barW - 1, 1), barH);
      x += barW;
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
