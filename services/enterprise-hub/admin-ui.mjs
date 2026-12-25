/**
 * Self-contained Web Portal & Admin Console served at GET / of Enterprise Hub.
 * @module enterprise-hub/admin-ui
 */

export const ADMIN_UI_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>倍联德 · 企业知识库与权限中心</title>
  <style>
    :root { --bg:#f7f7f8; --card:#fff; --line:#e5e7eb; --text:#111827; --sub:#6b7280; --brand:#2563eb; --danger:#dc2626; --ok:#059669; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif; background:var(--bg); color:var(--text); }
    header { display:flex; align-items:center; justify-content:space-between; padding:12px 24px; background:#fff; border-bottom:1px solid var(--line); }
    header h1 { margin:0; font-size:16px; font-weight:600; }
    .container { max-width:1100px; margin:20px auto; padding:0 16px; }
    .card { background:var(--card); border:1px solid var(--line); border-radius:10px; padding:16px; margin-bottom:16px; }
    .row { display:flex; gap:10px; flex-wrap:wrap; align-items:center; }
    input, select, textarea { border:1px solid var(--line); border-radius:6px; padding:7px 10px; font-size:13px; background:#fff; color:var(--text); }
    button { border:1px solid var(--line); border-radius:6px; padding:7px 12px; font-size:13px; cursor:pointer; background:#fff; color:var(--text); }
    button.primary { background:var(--brand); color:#fff; border-color:var(--brand); }
    button.danger { background:var(--danger); color:#fff; border-color:var(--danger); }
    button.ok { background:var(--ok); color:#fff; border-color:var(--ok); }
    .tabs { display:flex; gap:8px; margin-bottom:16px; }
    .tabs button.active { background:var(--text); color:#fff; border-color:var(--text); }
    .badge { display:inline-block; padding:2px 7px; border-radius:999px; font-size:11px; background:#eef2ff; color:#3730a3; }
    .badge.warn { background:#fef3c7; color:#92400e; }
    .badge.ok { background:#d1fae5; color:#065f46; }
    .badge.err { background:#fee2e2; color:#991b1b; }
    table { width:100%; border-collapse:collapse; font-size:13px; }
    th, td { text-align:left; padding:8px; border-bottom:1px solid var(--line); vertical-align:top; }
    th { color:var(--sub); font-weight:500; }
    .muted { color:var(--sub); font-size:12px; }
    .hit { border:1px solid var(--line); border-radius:8px; padding:10px 12px; margin-top:8px; background:#fafafa; }
    .hidden { display:none; }
  </style>
</head>
<body>
  <header>
    <h1>倍联德（Beiliande）· 企业知识库与权限中心</h1>
    <div id="userBar" class="row"></div>
  </header>
  <div class="container">
    <div id="loginBox" class="card" style="max-width:420px;margin:48px auto;">
      <h2 style="margin:0 0 12px;font-size:16px;">企业账号登录</h2>
      <p class="muted" style="margin:0 0 12px;">演示账号（默认密码 123456）：<code>xiaolin</code>（销售部）、<code>wangcai</code>（财务库管理员）、<code>zhangyan</code>（研发部）、<code>admin</code>（系统管理员）</p>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <input id="u" placeholder="用户名（如 xiaolin / wangcai / admin）" value="xiaolin" />
        <input id="p" type="password" placeholder="密码" value="123456" />
        <button class="primary" onclick="login()">登录</button>
        <div id="loginErr" class="muted" style="color:var(--danger);"></div>
      </div>
    </div>

    <div id="appBox" class="hidden">
      <div class="tabs">
        <button id="tab-kbs" class="active" onclick="showTab('kbs')">我的知识库与检索</button>
        <button id="tab-reqs" onclick="showTab('reqs')">我的申请</button>
        <button id="tab-admin" class="hidden" onclick="showTab('admin')">管理员审批与文档</button>
        <button id="tab-audit" class="hidden" onclick="showTab('audit')">审计日志</button>
      </div>

      <div id="pane-kbs">
        <div class="card">
          <div class="row">
            <input id="searchQ" style="flex:1;min-width:240px;" placeholder="输入问题测试带权限的 RAG 检索（如：华东区报价折扣上限 / 差旅住宿标准）" />
            <button class="primary" onclick="doSearch()">检索知识库</button>
          </div>
          <div id="searchOut" style="margin-top:10px;"></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">我有权限的知识库</h3>
          <div id="myKbs"></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">其他部门知识库（可申请限时访问）</h3>
          <div id="reqKbs"></div>
        </div>
      </div>

      <div id="pane-reqs" class="hidden">
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">我的权限申请记录</h3>
          <div id="myReqs"></div>
        </div>
      </div>

      <div id="pane-admin" class="hidden">
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">待处理与历史审批单</h3>
          <div id="adminReqs"></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">上传文档到知识库（支持 .docx / .pptx / .xlsx / .pdf / .md / .txt）</h3>
          <div class="row" style="margin-bottom:8px;">
            <select id="docKb" onchange="loadKbDocs()"></select>
            <input id="docTitle" placeholder="文档标题（选文件时可留空自动取文件名）" style="flex:1;" />
            <input id="docDate" placeholder="生效日期 2026-03-01" value="2026-03-01" style="width:140px;" />
          </div>
          <div class="row" style="margin-bottom:8px;">
            <input id="docFile" type="file" accept=".md,.txt,.csv,.docx,.pptx,.xlsx,.pdf" />
            <span class="muted">可选择本地 Office/PDF 文件自动解析，或直接在下方输入正文</span>
          </div>
          <textarea id="docContent" rows="4" style="width:100%;" placeholder="# 章节标题&#10;文档正文内容（选择文件上传时可留空）..."></textarea>
          <div style="margin-top:8px;"><button class="primary" onclick="uploadDoc()">发布文档并建立索引</button></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">当前知识库文档列表（支持标记失效/重新生效）</h3>
          <div id="kbDocs"></div>
        </div>
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">已生效临时授权（可随时撤销）</h3>
          <div id="adminGrants"></div>
        </div>
      </div>

      <div id="pane-audit" class="hidden">
        <div class="card">
          <h3 style="margin:0 0 10px;font-size:14px;">最近 50 条审计日志</h3>
          <div id="auditList"></div>
        </div>
      </div>
    </div>
  </div>

<script>
let token = localStorage.getItem('beiliande_hub_token') || '';
let me = null;

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(path, { ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || ('HTTP ' + res.status));
  return data;
}

async function login() {
  document.getElementById('loginErr').textContent = '';
  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: document.getElementById('u').value.trim(), password: document.getElementById('p').value }),
    });
    token = res.token;
    localStorage.setItem('beiliande_hub_token', token);
    await boot();
  } catch (e) {
    document.getElementById('loginErr').textContent = e.message;
  }
}

async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
  token = '';
  localStorage.removeItem('beiliande_hub_token');
  location.reload();
}

function showTab(name) {
  for (const t of ['kbs','reqs','admin','audit']) {
    document.getElementById('pane-' + t).classList.toggle('hidden', t !== name);
    document.getElementById('tab-' + t).classList.toggle('active', t === name);
  }
  if (name === 'reqs') loadMyReqs();
  if (name === 'admin') loadAdmin();
  if (name === 'audit') loadAudit();
}

async function boot() {
  if (!token) return;
  try {
    const res = await api('/api/auth/me');
    me = res.user;
  } catch {
    token = '';
    localStorage.removeItem('beiliande_hub_token');
    return;
  }
  document.getElementById('loginBox').classList.add('hidden');
  document.getElementById('appBox').classList.remove('hidden');
  const depts = me.departments.map(d => d.name).join('、') || '无部门';
  document.getElementById('userBar').innerHTML =
    '<span class="badge">' + me.displayName + '</span>' +
    '<span class="muted">部门：' + depts + ' ｜ 角色：' + me.role + '</span>' +
    '<button onclick="logout()">退出登录</button>';
  const isAdmin = me.role === 'super_admin' || me.role === 'kb_admin';
  document.getElementById('tab-admin').classList.toggle('hidden', !isAdmin);
  document.getElementById('tab-audit').classList.toggle('hidden', !isAdmin);
  await loadKbs();
}

async function loadKbs() {
  const { accessible, requestable } = await api('/api/me/kbs');
  document.getElementById('myKbs').innerHTML = accessible.length === 0 ? '<p class="muted">暂无已授权知识库</p>' :
    '<table><tr><th>知识库</th><th>说明</th><th>可见性</th><th>有效文档</th></tr>' +
    accessible.map(k => '<tr><td><b>' + k.name + '</b><div class="muted">' + k.id + '</div></td><td>' + k.description + '</td><td><span class="badge ok">' + k.visibility + '</span></td><td>' + k.docCount + ' 篇</td></tr>').join('') + '</table>';

  document.getElementById('reqKbs').innerHTML = requestable.length === 0 ? '<p class="muted">无其他可申请知识库</p>' :
    '<table><tr><th>知识库</th><th>说明</th><th>管理员</th><th>操作</th></tr>' +
    requestable.map(k => '<tr><td><b>' + k.name + '</b></td><td>' + k.description + '</td><td>' + k.ownerName + '</td><td>' +
      (k.pendingRequestId ? '<span class="badge warn">审批中</span>' : '<button class="primary" onclick="reqAccess(\\'' + k.id + '\\',\\'' + k.name + '\\')">申请限时权限</button>') +
    '</td></tr>').join('') + '</table>';
}

async function reqAccess(kbId, kbName) {
  const reason = prompt('申请访问「' + kbName + '」的用途说明：', '项目协作需要临时查阅相关规范');
  if (reason === null) return;
  const days = prompt('申请期限（天，1~90）：', '7');
  if (days === null) return;
  const res = await api('/api/access-requests', { method: 'POST', body: JSON.stringify({ kbId, reason, durationDays: Number(days) || 7 }) });
  alert(res.message);
  await loadKbs();
}

async function doSearch() {
  const q = document.getElementById('searchQ').value.trim();
  if (!q) return;
  const res = await api('/api/rag/search', { method: 'POST', body: JSON.stringify({ query: q, topK: 5 }) });
  if (!res.hits.length) {
    document.getElementById('searchOut').innerHTML = '<div class="muted">在当前有权访问的 ' + res.searchedKbCount + ' 个知识库中未检索到相关依据（未授权库已自动隔离）。</div>';
    return;
  }
  document.getElementById('searchOut').innerHTML = res.hits.map(h =>
    '<div class="hit"><div><b>' + h.docTitle + '</b> <span class="badge">' + h.kbName + '</span> <span class="muted">v' + h.version + ' · ' + h.section + ' · 得分 ' + h.score + '</span></div><div style="margin-top:6px;white-space:pre-wrap;font-size:13px;">' + h.snippet + '</div></div>'
  ).join('');
}

async function loadMyReqs() {
  const { requests } = await api('/api/me/access-requests');
  document.getElementById('myReqs').innerHTML = !requests.length ? '<p class="muted">暂无申请记录</p>' :
    '<table><tr><th>单号</th><th>知识库</th><th>理由</th><th>天数</th><th>状态</th><th>时间</th></tr>' +
    requests.map(r => '<tr><td>' + r.id + '</td><td>' + r.kb_name + '</td><td>' + r.reason + '</td><td>' + r.duration_days + ' 天</td><td><span class="badge">' + r.status + '</span></td><td>' + r.created_at + '</td></tr>').join('') + '</table>';
}

async function loadAdmin() {
  const { requests } = await api('/api/admin/access-requests');
  document.getElementById('adminReqs').innerHTML = !requests.length ? '<p class="muted">暂无待办或历史审批</p>' :
    '<table><tr><th>单号</th><th>申请人</th><th>知识库</th><th>理由</th><th>天数</th><th>状态</th><th>操作</th></tr>' +
    requests.map(r => '<tr><td>' + r.id + '</td><td>' + r.applicant_name + '</td><td>' + r.kb_name + '</td><td>' + r.reason + '</td><td>' + r.duration_days + ' 天</td><td><span class="badge">' + r.status + '</span></td><td>' +
      (r.status === 'pending' ? '<button class="ok" onclick="decide(\\'' + r.id + '\\',\\'approved\\')">批准</button> <button class="danger" onclick="decide(\\'' + r.id + '\\',\\'rejected\\')">驳回</button>' : (r.review_note || '-')) +
    '</td></tr>').join('') + '</table>';

  const { accessible } = await api('/api/me/kbs');
  document.getElementById('docKb').innerHTML = accessible.map(k => '<option value="' + k.id + '">' + k.name + '</option>').join('');
  await loadKbDocs();

  const { grants } = await api('/api/admin/grants');
  document.getElementById('adminGrants').innerHTML = !grants.length ? '<p class="muted">暂无临时个人授权</p>' :
    '<table><tr><th>授权ID</th><th>员工</th><th>知识库</th><th>状态</th><th>到期时间</th><th>操作</th></tr>' +
    grants.map(g => '<tr><td>' + g.id + '</td><td>' + g.user_name + '</td><td>' + g.kb_name + '</td><td><span class="badge">' + g.status + '</span></td><td>' + (g.expires_at || '长期') + '</td><td>' +
      (g.status === 'active' ? '<button class="danger" onclick="revokeGrant(\\'' + g.id + '\\')">立即撤权</button>' : '-') +
    '</td></tr>').join('') + '</table>';
}

async function decide(id, decision) {
  const note = prompt(decision === 'approved' ? '审批备注（可选）：' : '驳回理由：', '');
  if (note === null) return;
  await api('/api/admin/access-requests/' + id + '/decision', { method: 'POST', body: JSON.stringify({ decision, reviewNote: note }) });
  await loadAdmin();
}

async function revokeGrant(id) {
  if (!confirm('确认立即撤销该授权？撤销后下一次检索立即生效。')) return;
  await api('/api/admin/grants/' + id + '/revoke', { method: 'POST' });
  await loadAdmin();
}

async function loadKbDocs() {
  const kbId = document.getElementById('docKb').value;
  if (!kbId) return;
  try {
    const { documents } = await api('/api/admin/kbs/' + kbId + '/documents');
    document.getElementById('kbDocs').innerHTML = !documents.length ? '<p class="muted">暂无文档</p>' :
      '<table><tr><th>标题</th><th>格式</th><th>版本</th><th>切片</th><th>生效日期</th><th>状态</th><th>操作</th></tr>' +
      documents.map(d => '<tr><td><b>' + d.title + '</b></td><td>' + d.file_type + '</td><td>v' + d.version + '</td><td>' + d.chunk_count + '</td><td>' + d.effective_date + '</td><td><span class="badge ' + (d.status === 'active' ? 'ok' : 'warn') + '">' + d.status + '</span></td><td>' +
        (d.status === 'active'
          ? '<button onclick="setDocStatus(\\'' + d.id + '\\',\\'deprecated\\')">标记失效</button>'
          : '<button class="ok" onclick="setDocStatus(\\'' + d.id + '\\',\\'active\\')">重新生效</button>') +
      '</td></tr>').join('') + '</table>';
  } catch (e) {
    document.getElementById('kbDocs').innerHTML = '<p class="muted">' + e.message + '</p>';
  }
}

async function setDocStatus(docId, status) {
  await api('/api/admin/documents/' + docId + '/status', { method: 'PATCH', body: JSON.stringify({ status }) });
  await loadKbDocs();
  await loadKbs();
}

async function uploadDoc() {
  const kbId = document.getElementById('docKb').value;
  const title = document.getElementById('docTitle').value.trim();
  const content = document.getElementById('docContent').value.trim();
  const effectiveDate = document.getElementById('docDate').value.trim();
  const fileInput = document.getElementById('docFile');
  const file = fileInput.files && fileInput.files[0];

  let payload = { title, content, effectiveDate };
  if (file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    payload = { title, fileName: file.name, fileBase64: btoa(bin), effectiveDate };
  } else if (!title || !content) {
    return alert('请选择要上传的文件，或填写标题和正文');
  }
  const res = await api('/api/admin/kbs/' + kbId + '/documents', { method: 'POST', body: JSON.stringify(payload) });
  alert('文档已发布并切分为 ' + res.chunkCount + ' 个索引片段');
  document.getElementById('docTitle').value = '';
  document.getElementById('docContent').value = '';
  fileInput.value = '';
  await loadKbDocs();
  await loadKbs();
}

async function loadAudit() {
  const { logs } = await api('/api/admin/audit-logs');
  document.getElementById('auditList').innerHTML = '<table><tr><th>时间</th><th>操作人</th><th>动作</th><th>目标</th><th>结果</th><th>详情</th></tr>' +
    logs.map(l => '<tr><td>' + l.created_at + '</td><td>' + (l.actor_id || '-') + '</td><td>' + l.action + '</td><td>' + l.target_type + ':' + l.target_id + '</td><td>' + l.result + '</td><td class="muted">' + l.meta_json + '</td></tr>').join('') + '</table>';
}

boot();
</script>
</body>
</html>`
