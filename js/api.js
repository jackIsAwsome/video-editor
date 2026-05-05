// ── API Communication Module ──────────────────────
// Server-assisted localStorage hybrid.
// When the server is available, API calls go to the server.
// When it's not, callers receive {ok:false, _offline:true} and fall back.

const API = (() => {
  const BASE_URL = (() => {
    if (location.protocol === 'file:') return 'http://localhost:8000';
    return location.origin;
  })();

  let _token = localStorage.getItem('auth_token') || '';
  // When served by the backend (not file://), assume server is available immediately.
  // The async health check will correct this if wrong.
  let _serverAvailable = (location.protocol !== 'file:');

  function getToken() { return _token; }
  function isServerAvailable() { return _serverAvailable === true; }

  async function _fetch(method, path, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (_token) headers['Authorization'] = 'Bearer ' + _token;

    try {
      const resp = await fetch(BASE_URL + path, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000)
      });
      _serverAvailable = true;
      const data = await resp.json();
      if (resp.status === 401) {
        return { status: 401, ok: false, msg: data.detail || '请先登录', _unauthorized: true };
      }
      if (!resp.ok) {
        const detail = data.detail;
        const msg = typeof detail === 'string' ? detail : (Array.isArray(detail) ? detail.map(d => d.msg || '').join('; ') : '请求失败');
        return { status: resp.status, ok: false, msg: msg };
      }
      return { status: resp.status, ...data };
    } catch (e) {
      if (e.name === 'TimeoutError' || e.name === 'TypeError' || (e.message && e.message.includes('fetch'))) {
        _serverAvailable = false;
        return { ok: false, _offline: true, msg: '服务器不可用' };
      }
      throw e;
    }
  }

  async function checkServer() {
    const result = await _fetch('GET', '/api/health');
    _serverAvailable = result.ok === true;
    return _serverAvailable;
  }

  // ── Auth ──

  async function register(username, password) {
    const result = await _fetch('POST', '/api/auth/register', { username, password });
    if (result.ok && result.token) {
      _token = result.token;
      localStorage.setItem('auth_token', result.token);
    }
    return result;
  }

  async function login(username, password) {
    const result = await _fetch('POST', '/api/auth/login', { username, password });
    if (result.ok && result.token) {
      _token = result.token;
      localStorage.setItem('auth_token', result.token);
    }
    return result;
  }

  async function getMe() {
    return _fetch('GET', '/api/auth/me');
  }

  function logout() {
    _token = '';
    localStorage.removeItem('auth_token');
  }

  // ── Effects ──

  async function getMyEffects() {
    const result = await _fetch('GET', '/api/effects/mine');
    if (result.ok && result.effects) {
      result.effects.forEach(e => {
        e._serverId = e.id;
        e._serverUpdatedAt = e.updated_at;
      });
    }
    return result;
  }

  async function getMarketplace(search, sort, page, limit) {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (sort) params.set('sort', sort);
    if (page) params.set('page', String(page));
    if (limit) params.set('limit', String(limit));
    const qs = params.toString();
    return _fetch('GET', '/api/effects/marketplace' + (qs ? '?' + qs : ''));
  }

  async function getEffect(id) {
    return _fetch('GET', '/api/effects/' + id);
  }

  function _effectBody(effectDef) {
    return {
      type: effectDef.type,
      category: effectDef.category || 'filter',
      icon: effectDef.icon || '🤖',
      color: effectDef.color || '#e94560',
      inputs: effectDef.inputs || ['输入'],
      outputs: effectDef.outputs || ['输出'],
      shaderName: effectDef.shaderName || effectDef.type.toLowerCase(),
      params: (effectDef.params || []).map(p => ({
        name: p.name || '',
        label: p.label || p.name || '',
        min: p.min != null ? p.min : 0,
        max: p.max != null ? p.max : 10,
        step: p.step != null ? p.step : 0.5,
        default: p.default != null ? p.default : 5,
        unit: p.unit || ''
      })),
      shader: effectDef.shader,
      renderSrc: effectDef.renderSrc || null,
      vs: effectDef.vs || null,
      geometry: effectDef.geometry ? {
        vertices: Array.from(effectDef.geometry.vertices || []),
        attributes: effectDef.geometry.attributes || [],
        stride: effectDef.geometry.stride || 16,
        vertexCount: effectDef.geometry.vertexCount || 6,
        drawMode: effectDef.geometry.drawMode || 'TRIANGLES'
      } : null
    };
  }

  async function uploadEffect(effectDef) {
    const body = _effectBody(effectDef);
    let result = await _fetch('POST', '/api/effects', body);
    // If effect already exists on server, update it instead
    if (!result.ok && result.msg && result.msg.includes('已经上传过')) {
      // Find the server ID by listing user effects
      const mine = await getMyEffects();
      if (mine.ok && mine.effects) {
        const existing = mine.effects.find(e => e.type === effectDef.type);
        if (existing) {
          result = await _fetch('PUT', '/api/effects/' + existing.id, body);
        }
      }
    }
    if (result.ok && result.effect) {
      result.effect._serverId = result.effect.id;
      result.effect._serverUpdatedAt = result.effect.updated_at;
    }
    return result;
  }

  async function updateEffect(id, effectDef) {
    const body = _effectBody(effectDef);
    // Remove 'type' field for update (server doesn't allow changing type)
    const { type, ...updateBody } = body;
    const result = await _fetch('PUT', '/api/effects/' + id, updateBody);
    if (result.ok && result.effect) {
      result.effect._serverId = result.effect.id;
      result.effect._serverUpdatedAt = result.effect.updated_at;
    }
    return result;
  }

  async function deleteEffect(id) {
    return _fetch('DELETE', '/api/effects/' + id);
  }

  async function downloadEffect(id) {
    const result = await _fetch('POST', '/api/effects/' + id + '/download');
    if (result.ok && result.effect) {
      result.effect._serverId = result.effect.id;
    }
    return result;
  }

  // ── Projects ──

  async function listProjects() {
    return _fetch('GET', '/api/projects');
  }

  async function getProject(id) {
    return _fetch('GET', '/api/projects/' + id);
  }

  async function saveProject(name, data) {
    return _fetch('POST', '/api/projects', { name, data });
  }

  async function deleteProject(id) {
    return _fetch('DELETE', '/api/projects/' + id);
  }

  return {
    checkServer, isServerAvailable,
    getToken,
    register, login, getMe, logout,
    uploadEffect, getMyEffects, getMarketplace, getEffect,
    updateEffect, deleteEffect, downloadEffect,
    listProjects, getProject, saveProject, deleteProject
  };
})();
