// ── User System ───────────────────────────────────

let currentUser = localStorage.getItem('current_user') || '';

function getCurrentUser() { return currentUser; }

async function hashPassword(pwd) {
  const encoder = new TextEncoder();
  const data = encoder.encode(pwd);
  if (crypto.subtle) {
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback SHA-256 for non-secure contexts (HTTP without localhost)
  return sha256Fallback(data);
}

function sha256Fallback(data) {
  // Pure JS SHA-256 implementation
  function rightRotate(v, n) { return (v >>> n) | (v << (32 - n)); }
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  // data + 1 (0x80) + 8 (length), rounded up to 64-byte block
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const msg = new Uint8Array(paddedLen);
  msg.set(data);
  msg[data.length] = 0x80;
  const bits = data.length * 8;
  const view = new DataView(msg.buffer);
  // 64-bit big-endian length (upper 32 bits = 0, lower = bit count)
  view.setUint32(msg.length - 8, 0, false);
  view.setUint32(msg.length - 4, bits, false);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for (let i = 0; i < msg.length; i += 64) {
    const W = new Uint32Array(64);
    for (let t = 0; t < 16; t++) W[t] = view.getUint32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rightRotate(W[t-15], 7) ^ rightRotate(W[t-15], 18) ^ (W[t-15] >>> 3);
      const s1 = rightRotate(W[t-2], 17) ^ rightRotate(W[t-2], 19) ^ (W[t-2] >>> 10);
      W[t] = (W[t-16] + s0 + W[t-7] + s1) >>> 0;
    }
    let [a,b,c,d,e,f,g,h] = H;
    for (let t = 0; t < 64; t++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const T1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const T2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + T1) >>> 0; d = c; c = b; b = a; a = (T1 + T2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(v => v.toString(16).padStart(8, '0')).join('');
}

async function registerUser(name, pwd) {
  if (!name || !pwd) return { ok: false, msg: t('msgEmptyCreds') };
  if (name.length < 2) return { ok: false, msg: t('msgUserTooShort') };
  if (pwd.length < 4) return { ok: false, msg: t('msgPwdTooShort') };

  // Try server registration first
  if (typeof API !== 'undefined') {
    const serverResult = await API.register(name, pwd);
    if (serverResult.ok) {
      currentUser = name;
      localStorage.setItem('current_user', name);
      const hash = await hashPassword(pwd);
      localStorage.setItem('user_' + name + '_pwd', hash);
      localStorage.setItem('user_' + name + '_effects', '[]');
      updateUserUI();
      await syncEffectsAfterLogin();
      if (typeof loadSharedEffects === 'function') loadSharedEffects();
      if (typeof buildSidebar === 'function') buildSidebar();
      return { ok: true, msg: t('msgRegisterCloud') };
    }
    if (!serverResult._offline) {
      return { ok: false, msg: serverResult.msg || t('msgRegisterFailed') };
    }
  }

  // Fall back to localStorage registration
  if (localStorage.getItem('user_' + name + '_pwd')) {
    return { ok: false, msg: t('msgUserExists') };
  }
  const hash = await hashPassword(pwd);
  localStorage.setItem('user_' + name + '_pwd', hash);
  localStorage.setItem('user_' + name + '_effects', '[]');
  return loginUser(name, pwd);
}

async function loginUser(name, pwd) {
  if (!name || !pwd) return { ok: false, msg: t('msgEmptyFields') };

  // Try server login first
  if (typeof API !== 'undefined') {
    const serverResult = await API.login(name, pwd);
    if (serverResult.ok) {
      currentUser = name;
      localStorage.setItem('current_user', name);
      if (typeof _cloudAutoSaveDisabled !== 'undefined') _cloudAutoSaveDisabled = false;
      if (!localStorage.getItem('user_' + name + '_pwd')) {
        const hash = await hashPassword(pwd);
        localStorage.setItem('user_' + name + '_pwd', hash);
      }
      if (!localStorage.getItem('user_' + name + '_effects')) {
        localStorage.setItem('user_' + name + '_effects', '[]');
      }
      updateUserUI();
      restoreUserEffects();
      await syncEffectsAfterLogin();
      if (typeof loadSharedEffects === 'function') loadSharedEffects();
      if (typeof buildSidebar === 'function') buildSidebar();
      return { ok: true, msg: t('msgLoginCloud') };
    }
    if (!serverResult._offline) {
      return { ok: false, msg: serverResult.msg || t('msgWrongPassword') };
    }
  }

  // Fall back to localStorage login
  const stored = localStorage.getItem('user_' + name + '_pwd');
  if (!stored) return { ok: false, msg: t('msgUserNotFound') };
  const hash = await hashPassword(pwd);
  if (hash !== stored) return { ok: false, msg: t('msgWrongPassword') };
  currentUser = name;
  localStorage.setItem('current_user', name);
  updateUserUI();
  restoreUserEffects();
  if (typeof loadSharedEffects === 'function') loadSharedEffects();
  if (typeof buildSidebar === 'function') buildSidebar();
  return { ok: true, msg: t('msgLoginSuccess', { name: name }) };
}

function logoutUser() {
  currentUser = '';
  localStorage.removeItem('current_user');
  // Clear server token
  if (typeof API !== 'undefined') API.logout();
  // Clear generated effects in memory (but keep in localStorage)
  generatedEffectDefs.length = 0;
  saveGeneratedEffects();
  updateUserUI();
  if (typeof loadSharedEffects === 'function') loadSharedEffects();
  buildSidebar();
}

// ── Sync effects with server ──────────────────────

async function syncEffectsAfterLogin() {
  if (typeof API === 'undefined') return;
  // Upload local-only effects to server
  const localEffects = getUserEffects();
  for (const def of localEffects) {
    if (!def.type || !def.shader) continue;
    if (def._serverId) continue; // already synced
    const result = await API.uploadEffect(def);
    if (result.ok && result.effect) {
      def._serverId = result.effect.id;
    }
  }
  if (localEffects.some(d => !d._serverId)) {
    saveUserEffects(localEffects);
  }
  // Download server-only effects to local
  const serverResult = await API.getMyEffects();
  if (serverResult.ok && serverResult.effects) {
    const localTypes = new Set(localEffects.map(d => d.type));
    let added = false;
    for (const srvEff of serverResult.effects) {
      if (localTypes.has(srvEff.type)) continue;
      localEffects.push(srvEff);
      added = true;
    }
    if (added) saveUserEffects(localEffects);
  }
}

// ── Per-user generated effects ────────────────────

function getUserEffects() {
  if (!currentUser) return [];
  try {
    return JSON.parse(localStorage.getItem('user_' + currentUser + '_effects') || '[]');
  } catch (e) { return []; }
}

function saveUserEffects(defs) {
  if (!currentUser) return;
  const toSave = defs.map(d => ({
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
  localStorage.setItem('user_' + currentUser + '_effects', JSON.stringify(toSave));
}

function restoreUserEffects() {
  if (!currentUser) return;
  // Clear any existing generated effects from previous user
  generatedEffectDefs.length = 0;
  const saved = getUserEffects();
  saved.forEach(def => {
    if (!def.type || !def.shader) return;
    if (EffectRegistry.nodeDefs()[def.type]) return;
    try {
      EffectRegistry.register(def);
      // Shader compiled by precompileAllShaders() during init(), or compile now if WebGL ready
      if (typeof compileEffectShader === 'function' && typeof glReady !== 'undefined' && glReady) {
        compileEffectShader(def.shaderName);
      }
      generatedEffectDefs.push(def);
      injectNodeCSS(def.type, def.color);
    } catch (e) {
      console.warn('Restore effect failed:', def.type, e);
    }
  });
  if (typeof buildSidebar === 'function') buildSidebar();
}

// ── UI ────────────────────────────────────────────

function updateUserUI() {
  const loginPanel = document.getElementById('login-panel');
  const userInfo = document.getElementById('user-info');
  const userName = document.getElementById('user-name');

  if (currentUser) {
    if (loginPanel) loginPanel.style.display = 'none';
    if (userInfo) userInfo.style.display = '';
    if (userName) userName.textContent = currentUser;
  } else {
    if (loginPanel) loginPanel.style.display = '';
    if (userInfo) userInfo.style.display = 'none';
  }
}

async function handleRegister() {
  const name = document.getElementById('login-name').value.trim();
  const pwd = document.getElementById('login-pwd').value;
  const result = await registerUser(name, pwd);
  showLoginMsg(result.msg, result.ok);
}

async function handleLogin() {
  const name = document.getElementById('login-name').value.trim();
  const pwd = document.getElementById('login-pwd').value;
  const result = await loginUser(name, pwd);
  showLoginMsg(result.msg, result.ok);
}

function showLoginMsg(msg, ok) {
  const el = document.getElementById('login-msg');
  el.textContent = msg;
  el.style.color = ok ? '#4caf50' : '#e94560';
}

// Init
updateUserUI();
