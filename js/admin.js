// Admin page logic
const API_BASE = window.location.origin + '/api';

function getToken() {
  return localStorage.getItem('admin_token');
}

function setToken(t) {
  localStorage.setItem('admin_token', t);
}

async function apiCall(method, path, body) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

// Check if already logged in
(async function checkAuth() {
  const token = getToken();
  if (!token) return;
  const result = await apiCall('GET', '/auth/me');
  if (result.ok && result.user && result.user.role === 'admin') {
    showDashboard(result.user);
  } else {
    localStorage.removeItem('admin_token');
  }
})();

async function doLogin() {
  const username = document.getElementById('login-user').value.trim();
  const password = document.getElementById('login-pass').value;
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  if (!username || !password) {
    errEl.textContent = '请输入用户名和密码';
    return;
  }

  const result = await apiCall('POST', '/auth/login', { username, password });
  if (!result.ok) {
    errEl.textContent = result.msg || '登录失败';
    return;
  }

  if (result.user.role !== 'admin') {
    errEl.textContent = '此账号不是管理员，无法访问后台管理';
    return;
  }

  setToken(result.token);
  showDashboard(result.user);
}

function showDashboard(user) {
  document.getElementById('login-box').style.display = 'none';
  document.getElementById('dashboard').style.display = 'block';
  document.getElementById('btn-logout').style.display = '';
  document.getElementById('header-user').innerHTML = '👤 <strong>' + user.username + '</strong> (管理员)';
  loadUsers();
}

function doLogout() {
  localStorage.removeItem('admin_token');
  location.reload();
}

async function loadUsers() {
  const result = await apiCall('GET', '/admin/users');
  const tbody = document.getElementById('user-table');
  const empty = document.getElementById('empty-msg');

  if (!result.ok) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--accent);">加载失败：' + (result.detail || '权限不足') + '</td></tr>';
    return;
  }

  const users = result.users;
  if (!users || users.length === 0) {
    tbody.innerHTML = '';
    empty.style.display = 'block';
    renderStats([]);
    return;
  }

  empty.style.display = 'none';
  renderStats(users);

  tbody.innerHTML = users.map(u => {
    const roleBadge = u.role === 'admin'
      ? '<span class="badge badge-admin">管理员</span>'
      : '<span class="badge badge-user">用户</span>';
    return '<tr>' +
      '<td>' + u.id + '</td>' +
      '<td>' + escHtml(u.username) + '</td>' +
      '<td>' + roleBadge + '</td>' +
      '<td>' + (u.created_at || '-') + '</td>' +
      '<td>' + u.effect_count + '</td>' +
      '<td>' + u.project_count + '</td>' +
      '</tr>';
  }).join('');
}

function renderStats(users) {
  const total = users.length;
  const adminCount = users.filter(u => u.role === 'admin').length;
  const totalEffects = users.reduce((s, u) => s + (u.effect_count || 0), 0);
  const totalProjects = users.reduce((s, u) => s + (u.project_count || 0), 0);

  document.getElementById('stats-bar').innerHTML =
    '<div class="stat-card"><div class="num">' + total + '</div><div class="label">总用户数</div></div>' +
    '<div class="stat-card"><div class="num">' + adminCount + '</div><div class="label">管理员</div></div>' +
    '<div class="stat-card"><div class="num">' + totalEffects + '</div><div class="label">总特效数</div></div>' +
    '<div class="stat-card"><div class="num">' + totalProjects + '</div><div class="label">总工程数</div></div>';
}

function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}
