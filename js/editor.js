// ── Node Editor ──────────────────────────────────────
// Node creation, rendering, dragging, connections

let nodes = [];
let connections = [];
let nextId = 1;
let selectedNode = null;
let connectingFrom = null;
let dragNode = null;
let dragOffset = { x: 0, y: 0 };
let viewOffset = { x: 0, y: 0 };
let scale = 1;
let panning = null;

// ── Undo / Redo ─────────────────────────────────────
let undoStack = [];
let redoStack = [];
const MAX_UNDO = 80;

function snapshotState() {
  return {
    nodes: nodes.map(n => ({ id: n.id, type: n.type, x: n.x, y: n.y, params: JSON.parse(JSON.stringify(n.params)) })),
    connections: connections.map(c => ({ from: c.from, to: c.to })),
    nextId: nextId,
  };
}

function restoreState(s) {
  nodes = s.nodes.map(n => ({ ...n, params: { ...n.params } }));
  connections = s.connections.map(c => ({ ...c }));
  nextId = s.nextId;
  selectedNode = null;
  renderAll();
}

function pushUndo() {
  redoStack = [];
  undoStack.push(snapshotState());
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  updateUndoRedoUI();
}

function performUndo() {
  if (undoStack.length === 0) return;
  redoStack.push(snapshotState());
  restoreState(undoStack.pop());
  updateUndoRedoUI();
}

function performRedo() {
  if (redoStack.length === 0) return;
  undoStack.push(snapshotState());
  restoreState(redoStack.pop());
  updateUndoRedoUI();
}

function updateUndoRedoUI() {
  const btnU = document.getElementById('btn-undo');
  const btnR = document.getElementById('btn-redo');
  if (btnU) btnU.disabled = undoStack.length === 0;
  if (btnR) btnR.disabled = redoStack.length === 0;
}

// Debounce helpers for continuous interactions (slider drag, node move)
let _undoSnapped = false;
function undoSnap() { if (!_undoSnapped) { pushUndo(); _undoSnapped = true; } }
function undoUnlock() { _undoSnapped = false; }
document.addEventListener('mouseup', undoUnlock);

function addNode(type) {
  const wrap = document.getElementById('node-editor-wrap');
  const rect = wrap.getBoundingClientRect();
  const x = rect.width / 2 - 80 + (Math.random() - 0.5) * 200;
  const y = rect.height / 2 - 50 + (Math.random() - 0.5) * 200;
  const def = EffectRegistry.nodeDefs()[type];
  if (!def) return;

  pushUndo();
  const node = { id: nextId++, type, x, y, params: {} };
  (def.params || []).forEach(p => { node.params[p.name] = p.default; });
  nodes.push(node);
  renderAll();
}

function renderNode(node) {
  const def = EffectRegistry.nodeDefs()[node.type];
  if (!def) return;
  let oldEl = document.getElementById('node-' + node.id);
  if (oldEl) oldEl.remove();

  const el = document.createElement('div');
  el.className = 'node node-type-' + node.type;
  el.id = 'node-' + node.id;
  el.style.left = node.x + 'px';
  el.style.top = node.y + 'px';
  el.innerHTML = `
    <div class="node-header"><span class="icon">${def.icon||''}</span>${node.type}<button class="reset-btn" title="重置参数为默认值" onclick="event.stopPropagation();resetNodeParams(${node.id})">↺</button></div>
    <div class="node-body">
      ${(def.params || []).map(p => {
        if (p.type === 'text') {
          return `
            <label>${p.label}</label>
            <input type="text" class="node-text-input" value="${node.params[p.name]}" data-param="${p.name}" placeholder="${p.default||''}"
              oninput="updateParam(${node.id},'${p.name}',this.value,'')">
          `;
        }
        if (p.type === 'color') {
          return `
            <label>${p.label}</label>
            <input type="color" class="node-color-input" value="${node.params[p.name]}" data-param="${p.name}"
              oninput="updateParam(${node.id},'${p.name}',this.value,'')">
          `;
        }
        return `
          <label>${p.label} <span class="value" id="val-${node.id}-${p.name}">${node.params[p.name]}${p.unit||''}</span></label>
          <input type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${node.params[p.name]}" data-param="${p.name}"
            oninput="updateParam(${node.id},'${p.name}',this.value,'${p.unit||''}')">
        `;
      }).join('')}
    </div>`;

  // Ports
  (def.inputs || []).forEach((name, i) => {
    const port = document.createElement('div');
    port.className = 'port in';
    port.style.top = (28 + i * 22) + 'px';
    port.title = name;
    port.addEventListener('mousedown', e => { e.stopPropagation(); startConnect(node.id, 'in'); });
    port.addEventListener('mouseup', e => { e.stopPropagation(); finishConnect(node.id, 'in'); });
    el.appendChild(port);
  });
  (def.outputs || []).forEach((name, i) => {
    const port = document.createElement('div');
    port.className = 'port out';
    port.style.top = (28 + i * 22) + 'px';
    port.title = name;
    port.addEventListener('mousedown', e => { e.stopPropagation(); startConnect(node.id, 'out'); });
    port.addEventListener('mouseup', e => { e.stopPropagation(); finishConnect(node.id, 'out'); });
    el.appendChild(port);
  });

  // Drag
  el.addEventListener('mousedown', e => {
    if (e.target.classList.contains('port')) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'LABEL') return;
    if (e.button !== 0) return;
    selectNode(node);
    dragNode = node;
    dragOffset.x = e.clientX - node.x;
    dragOffset.y = e.clientY - node.y;
  });

  // Double-click to delete
  el.addEventListener('dblclick', () => { deleteNode(node.id); });

  // Right-click context menu
  el.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    selectNode(node);
    showCtxMenu(e.clientX, e.clientY, node.id);
  });

  document.getElementById('node-layer').appendChild(el);
}

function renderAll() {
  document.getElementById('node-layer').innerHTML = '';
  applyViewTransform();
  nodes.forEach(n => renderNode(n));
  drawConnections();
  if (typeof autoSave === 'function') autoSave();
}

function getPortPos(nodeId, portType) {
  const el = document.getElementById('node-' + nodeId);
  if (!el) {
    const n = nodes.find(nd => nd.id === nodeId);
    return n ? { x: n.x + (portType === 'out' ? 170 : -7), y: n.y + 35 } : { x: 0, y: 0 };
  }
  const nodeRect = el.getBoundingClientRect();
  const wrapRect = document.getElementById('node-editor-wrap').getBoundingClientRect();
  const port = el.querySelector('.port.' + portType);
  if (port) {
    const pr = port.getBoundingClientRect();
    return { x: pr.left - wrapRect.left + pr.width / 2, y: pr.top - wrapRect.top + pr.height / 2 };
  }
  return { x: nodeRect.left - wrapRect.left + (portType === 'out' ? nodeRect.width : 0), y: nodeRect.top - wrapRect.top + 35 };
}

function drawConnections() {
  const svg = document.getElementById('node-canvas');
  const wrap = document.getElementById('node-editor-wrap');
  svg.setAttribute('viewBox', `0 0 ${wrap.clientWidth} ${wrap.clientHeight}`);
  svg.style.width = wrap.clientWidth + 'px';
  svg.style.height = wrap.clientHeight + 'px';

  let html = '';
  if (connectingFrom) {
    const pos = getPortPos(connectingFrom.nodeId, 'out');
    html += `<line x1="${pos.x}" y1="${pos.y}" x2="${connectingFrom.mx}" y2="${connectingFrom.my}" stroke="#ffb74d" stroke-width="2" stroke-dasharray="6,4"/>`;
  }

  connections.forEach(c => {
    const fromPos = getPortPos(c.from, 'out');
    const toPos = getPortPos(c.to, 'in');
    const cx1 = fromPos.x + 50, cx2 = toPos.x - 50;
    html += `<path d="M${fromPos.x},${fromPos.y} C${cx1},${fromPos.y} ${cx2},${toPos.y} ${toPos.x},${toPos.y}"
      stroke="#ffb74d" stroke-width="3" fill="none" stroke-linecap="round"
      style="pointer-events:stroke;cursor:pointer;"
      onclick="deleteConnection(${c.from},${c.to})"/>`;
  });
  svg.innerHTML = html;
}

function startConnect(nodeId, portType) {
  if (portType === 'out') {
    connectingFrom = { nodeId, port: portType, mx: 0, my: 0 };
  }
}

function finishConnect(nodeId, portType) {
  if (!connectingFrom) return;
  if (connectingFrom.nodeId === nodeId) { connectingFrom = null; drawConnections(); return; }
  pushUndo();
  if (connectingFrom.port === 'out' && portType === 'in') {
    connections = connections.filter(c => c.to !== nodeId);
    connections.push({ from: connectingFrom.nodeId, to: nodeId });
  } else if (connectingFrom.port === 'in' && portType === 'out') {
    connections = connections.filter(c => c.to !== connectingFrom.nodeId);
    connections.push({ from: nodeId, to: connectingFrom.nodeId });
  }
  connectingFrom = null;
  drawConnections();
}

function deleteConnection(fromId, toId) {
  event.stopPropagation();
  pushUndo();
  connections = connections.filter(c => !(c.from === fromId && c.to === toId));
  drawConnections();
}

function selectNode(node) {
  document.querySelectorAll('.node.selected').forEach(el => el.classList.remove('selected'));
  selectedNode = node;
  document.getElementById('node-' + node.id)?.classList.add('selected');
}

function deleteNode(id) {
  pushUndo();
  nodes = nodes.filter(n => n.id !== id);
  connections = connections.filter(c => c.from !== id && c.to !== id);
  if (selectedNode && selectedNode.id === id) selectedNode = null;
  renderAll();
}

function resetNodeParams(nodeId) {
  const node = nodes.find(n => n.id === nodeId);
  if (!node) return;
  const def = EffectRegistry.nodeDefs()[node.type];
  if (!def) return;
  (def.params || []).forEach(p => {
    node.params[p.name] = p.default;
    const valEl = document.getElementById('val-' + nodeId + '-' + p.name);
    if (valEl) valEl.textContent = (p.type === 'text' || p.type === 'color' ? '' : p.default) + (p.unit || '');
    const inputEl = document.querySelector('#node-' + nodeId + ' input[data-param="' + p.name + '"]');
    if (inputEl) inputEl.value = p.default;
  });
}

function updateParam(nodeId, paramName, value, unit) {
  const node = nodes.find(n => n.id === nodeId);
  if (!node) return;
  const def = EffectRegistry.nodeDefs()[node.type];
  const pDef = (def.params || []).find(p => p.name === paramName);
  if (pDef && (pDef.type === 'text' || pDef.type === 'color')) {
    undoSnap();
    node.params[paramName] = value;
  } else {
    undoSnap();
    node.params[paramName] = parseFloat(value);
  }
  const valEl = document.getElementById('val-' + nodeId + '-' + paramName);
  if (valEl) valEl.textContent = value + unit;
  if (typeof scheduleAutoSave === 'function') scheduleAutoSave();
}

function getChain() {
  const outputNode = nodes.find(n => n.type === 'Output');
  if (!outputNode) return [];
  const chain = [];
  let current = outputNode;
  const visited = new Set();
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (current.type !== 'Output') chain.unshift(current);
    const conn = connections.find(c => c.to === current.id);
    if (!conn) {
      if (current.type === 'Output') {
        const srcConn = connections.find(c => c.to === outputNode.id);
        if (srcConn) { current = nodes.find(n => n.id === srcConn.from); continue; }
      }
      break;
    }
    current = nodes.find(n => n.id === conn.from);
  }
  return chain;
}

// ── Context menu ─────────────────────────────────────
function showCtxMenu(x, y, nodeId) {
  const menu = document.getElementById('ctx-menu');
  const node = nodeId ? nodes.find(n => n.id === nodeId) : null;
  let html = '';
  if (node) {
    html += `<div class="item" onclick="duplicateNode(${node.id});hideCtxMenu()">${t('copyNode')}</div>`;
    html += `<div class="item" onclick="disconnectNode(${node.id});hideCtxMenu()">${t('disconnectAll')}</div>`;
    html += `<div class="divider"></div>`;
    html += `<div class="item" onclick="deleteNode(${node.id});hideCtxMenu()">${t('deleteNode')}</div>`;
  } else {
    EffectRegistry.all().forEach(e => {
      if (e.category === 'basic') return;
      html += `<div class="item" onclick="addNode('${e.type}');hideCtxMenu()">${e.icon} ${t('addPrefix')}${e.type}</div>`;
    });
  }
  menu.innerHTML = html;
  menu.style.display = 'block';
  menu.style.left = Math.min(x, window.innerWidth - 180) + 'px';
  menu.style.top = Math.min(y, window.innerHeight - 200) + 'px';
}

function hideCtxMenu() { document.getElementById('ctx-menu').style.display = 'none'; }
document.addEventListener('click', hideCtxMenu);

// ── Node search popup ──────────────────────────────
function openNodeSearch(cx, cy) {
  const popup = document.getElementById('node-search-popup');
  const input = document.getElementById('node-search-input');
  const results = document.getElementById('node-search-results');
  popup.classList.add('show');
  input.value = '';
  input.focus();
  filterNodeSearch('');
}

function filterNodeSearch(query) {
  const results = document.getElementById('node-search-results');
  const all = EffectRegistry.all().filter(e => e.category !== 'basic');
  const q = query.toLowerCase();
  const filtered = q ? all.filter(e => e.type.toLowerCase().includes(q)) : all;
  if (filtered.length === 0) {
    results.innerHTML = '<div class="sr-empty">'+t('noMatch')+'</div>';
    return;
  }
  results.innerHTML = filtered.map(e =>
    `<div class="sr-item" data-type="${e.type}" onmousedown="event.preventDefault();selectSearchNode('${e.type}')">
      <span class="sr-icon">${e.icon||''}</span>${e.type}
    </div>`
  ).join('');
}

function selectSearchNode(type) {
  document.getElementById('node-search-popup').classList.remove('show');
  addNode(type);
  autoConnectChain();
}

function closeNodeSearch() {
  document.getElementById('node-search-popup').classList.remove('show');
}

document.getElementById('node-search-input').addEventListener('input', e => {
  filterNodeSearch(e.target.value);
});

document.getElementById('node-search-input').addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeNodeSearch();
  } else if (e.key === 'Enter') {
    const first = document.querySelector('#node-search-results .sr-item');
    if (first) selectSearchNode(first.dataset.type);
  }
});

// Close on click outside
document.addEventListener('mousedown', e => {
  const popup = document.getElementById('node-search-popup');
  if (popup.classList.contains('show') && !popup.contains(e.target)) {
    closeNodeSearch();
  }
});

function duplicateNode(id) {
  const node = nodes.find(n => n.id === id);
  if (!node) return;
  pushUndo();
  nodes.push({ id: nextId++, type: node.type, x: node.x + 40, y: node.y + 40, params: { ...node.params } });
  renderAll();
}

function disconnectNode(id) {
  pushUndo();
  connections = connections.filter(c => c.from !== id && c.to !== id);
  renderAll();
}

function applyViewTransform() {
  document.getElementById('node-layer').style.transform =
    `translate(${viewOffset.x}px, ${viewOffset.y}px) scale(${scale})`;
}

// Mouse events
document.addEventListener('mousemove', e => {
  if (dragNode) {
    undoSnap();
    dragNode.x = e.clientX - dragOffset.x;
    dragNode.y = e.clientY - dragOffset.y;
    const el = document.getElementById('node-' + dragNode.id);
    if (el) { el.style.left = dragNode.x + 'px'; el.style.top = dragNode.y + 'px'; }
    drawConnections();
  }
  if (panning) {
    viewOffset.x = e.clientX - panning.sx;
    viewOffset.y = e.clientY - panning.sy;
    applyViewTransform();
    drawConnections();
  }
  if (connectingFrom) {
    connectingFrom.mx = e.clientX;
    connectingFrom.my = e.clientY;
    drawConnections();
  }
});

document.addEventListener('mouseup', () => {
  dragNode = null;
  if (panning) {
    panning = null;
    document.getElementById('node-editor-wrap').classList.remove('grabbing');
  }
});

// Editor wrap events
document.getElementById('node-editor-wrap').addEventListener('mousedown', e => {
  if (e.target === e.currentTarget || e.target.id === 'node-canvas' || e.target.id === 'node-layer') {
    if (e.button === 0) {
      panning = { sx: e.clientX - viewOffset.x, sy: e.clientY - viewOffset.y };
      e.currentTarget.classList.add('grabbing');
    }
    document.querySelectorAll('.node.selected').forEach(el => el.classList.remove('selected'));
    selectedNode = null;
  }
});

document.getElementById('node-editor-wrap').addEventListener('dblclick', e => {
  if (e.target === e.currentTarget || e.target.id === 'node-canvas' || e.target.id === 'node-layer') {
    openNodeSearch(e.clientX, e.clientY);
  }
});

document.getElementById('node-editor-wrap').addEventListener('contextmenu', e => {
  if (e.target === e.currentTarget || e.target.id === 'node-canvas' || e.target.id === 'node-layer') {
    e.preventDefault();
    showCtxMenu(e.clientX, e.clientY, null);
  }
});

// Wheel zoom
document.getElementById('node-editor-wrap').addEventListener('wheel', e => {
  e.preventDefault();
  const wrap = document.getElementById('node-editor-wrap');
  const rect = wrap.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;

  const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
  const newScale = Math.max(0.15, Math.min(5, scale * factor));

  // Zoom toward cursor
  viewOffset.x = mx - (mx - viewOffset.x) * (newScale / scale);
  viewOffset.y = my - (my - viewOffset.y) * (newScale / scale);
  scale = newScale;

  applyViewTransform();
  drawConnections();
}, { passive: false });

// Keyboard
document.addEventListener('keydown', e => {
  // Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y: undo/redo
  if (e.ctrlKey && !e.altKey && !e.metaKey) {
    if (e.key === 'z' || e.key === 'Z') {
      e.preventDefault();
      if (e.shiftKey) { performRedo(); } else { performUndo(); }
      return;
    }
    if (e.key === 'y' || e.key === 'Y') {
      e.preventDefault();
      performRedo();
      return;
    }
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNode && document.activeElement === document.body) {
    deleteNode(selectedNode.id);
  }
  if (e.key === ' ' && document.activeElement === document.body) {
    e.preventDefault();
    if (origVideo.src) {
      origVideo.paused ? origVideo.play().catch(() => {}) : origVideo.pause();
    }
  }
  if (e.key === 'Escape') {
    connectingFrom = null;
    drawConnections();
    if (typeof isPopupOpen === 'function') {
      if (isPopupOpen('orig')) toggleEnlarge('orig');
      if (isPopupOpen('fx')) toggleEnlarge('fx');
    }
  }
});

window.addEventListener('resize', () => { drawConnections(); });
