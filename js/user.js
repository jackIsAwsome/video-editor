// ── User System ───────────────────────────────────

let currentUser = localStorage.getItem('current_user') || '';

function getCurrentUser() { return currentUser; }

async function hashPassword(pwd) {
  const encoder = new TextEncoder();
  const data = encoder.encode(pwd);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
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
