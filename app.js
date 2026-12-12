// Tim Muse — web mandiri. Data hub diambil lewat /api/data (kunci di server).
(function () {
  var ROLE_MENTIONS = {
    '1580760663347830874': 'Dalijo',
    '1580760788111462440': 'Jaino',
    '1580760876368007279': 'Samidi',
    '1580760951794434192': 'Marpuah',
    '421913677302726658': 'Founder'
  };
  var AGENT_ORDER = ['koordinator', 'pengembang', 'riset', 'konten'];
  var state = { agents: {}, messages: [], tasks: [], approvals: [], audit: [], recipient: 'semua', tab: 'obrolan', loaded: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function agentName(id) {
    if (id === 'semua') return 'Semua Agen';
    var a = state.agents[id];
    return a ? a.display_name : id;
  }
  function avatarHtml(id, cls) {
    var src = window.AVATARS && window.AVATARS[id];
    if (src) return '<img class="' + (cls || 'avatar') + '" src="' + src + '" alt="">';
    var a = state.agents[id];
    var color = a ? a.color : '#5865f2';
    var initial = agentName(id).charAt(0).toUpperCase();
    return '<div class="avatar-fallback" style="background:' + esc(color) + '">' + esc(initial) + '</div>';
  }
  function fmtTime(iso) {
    var d = new Date(iso);
    var now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    var time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
    if (sameDay) return time;
    return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }) + ' ' + time;
  }
  function renderBody(body) {
    var text = esc(body);
    text = text.replace(/&lt;@&amp;(\d+)&gt;/g, function (m, id) {
      return '<span class="mention">@' + esc(ROLE_MENTIONS[id] || 'agen') + '</span>';
    });
    text = text.replace(/&lt;@(\d+)&gt;/g, function (m, id) {
      return '<span class="mention">@' + esc(ROLE_MENTIONS[id] || 'Founder') + '</span>';
    });
    return text;
  }

  // ---------- rendering ----------
  function renderBadge() {
    var active = state.tasks.some(function (t) {
      return ['baru', 'diambil', 'dikerjakan', 'menunggu_persetujuan'].indexOf(t.status) >= 0;
    });
    var recentAgentMsg = state.messages.some(function (m) {
      return m.sender_id !== 'owner' && (Date.now() - new Date(m.created_at).getTime()) < 5 * 60 * 1000;
    });
    var badge = $('liveBadge');
    if (active || recentAgentMsg) { badge.textContent = 'LIVE'; badge.className = 'badge live'; }
    else { badge.textContent = 'STANDBY'; badge.className = 'badge standby'; }
  }

  function renderDashboard() {
    var counts = {};
    state.tasks.forEach(function (t) { counts[t.status] = (counts[t.status] || 0) + 1; });
    var waiting = counts['menunggu_persetujuan'] || 0;
    var working = (counts['dikerjakan'] || 0) + (counts['diambil'] || 0) + (counts['baru'] || 0);
    var done = counts['selesai'] || 0;
    var html = '<div class="stat-grid">' +
      stat(waiting, 'Menunggu persetujuan') +
      stat(working, 'Tugas berjalan') +
      stat(done, 'Tugas selesai') +
      stat(state.messages.length, 'Pesan terakhir dimuat') +
      '</div>';
    html += '<h2 class="section">Aktivitas terakhir</h2>';
    var recent = state.messages.slice(-8).reverse();
    if (!recent.length) html += '<div class="empty">Belum ada aktivitas.</div>';
    recent.forEach(function (m) {
      html += '<div class="activity-item">' + avatarHtml(m.sender_id) +
        '<div><b>' + esc(agentName(m.sender_id)) + '</b> → ' + esc(agentName(m.recipient_id)) +
        '<div>' + esc(truncate(m.body, 110)) + '</div></div>' +
        '<span class="when">' + fmtTime(m.created_at) + '</span></div>';
    });
    var pendingApprovals = state.approvals.filter(function (a) { return a.status === 'pending'; });
    html += '<h2 class="section">Approval Level 3 menunggu (' + pendingApprovals.length + ')</h2>';
    if (!pendingApprovals.length) html += '<div class="empty">Tidak ada approval menunggu.</div>';
    pendingApprovals.forEach(function (a) {
      html += '<div class="activity-item"><div><b>' + esc(a.action) + '</b> → ' + esc(a.target) +
        '<div>diminta ' + esc(agentName(a.requested_by)) + (a.task_id ? ' · tugas ' + esc(a.task_id) : '') + '</div></div>' +
        '<span class="when">' + fmtTime(a.created_at) + '</span></div>';
    });
    html += '<h2 class="section">Audit terakhir</h2>';
    if (!state.audit.length) html += '<div class="empty">Belum ada audit.</div>';
    state.audit.slice(0, 10).forEach(function (a) {
      html += '<div class="activity-item"><div><b>' + esc(agentName(a.agent_id)) + '</b> · ' + esc(a.action) +
        '<div>' + esc(a.object_type || '') + ' ' + esc(a.object_id || '') + '</div></div>' +
        '<span class="when">' + fmtTime(a.created_at) + '</span></div>';
    });
    $('tab-dashboard').innerHTML = html;
    function stat(n, label) {
      return '<div class="stat"><div class="num">' + n + '</div><div class="label">' + label + '</div></div>';
    }
    function truncate(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }
  }

  function renderMessages() {
    var box = $('messages');
    if (!state.messages.length) { box.innerHTML = '<div class="empty">Belum ada pesan.</div>'; return; }
    var nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 240;
    box.innerHTML = state.messages.map(function (m) {
      var to = m.recipient_id === 'semua'
        ? '<span class="msg-to">ke semua</span>'
        : '<span class="msg-to">ke ' + esc(agentName(m.recipient_id)) + '</span>';
      var a = state.agents[m.sender_id];
      var nameColor = a ? ' style="color:' + esc(a.color) + '"' : '';
      return '<div class="msg">' + avatarHtml(m.sender_id) +
        '<div class="msg-body"><div class="msg-head">' +
        '<span class="msg-name"' + nameColor + '>' + esc(agentName(m.sender_id)) + '</span>' +
        '<span class="msg-time">' + fmtTime(m.created_at) + '</span>' + to +
        '</div><div class="msg-text">' + renderBody(m.body) + '</div></div></div>';
    }).join('');
    if (state.tab === 'obrolan' && (nearBottom || !state.loaded)) {
      window.scrollTo(0, document.body.scrollHeight);
    }
  }

  function renderChips() {
    var options = [{ id: 'semua', label: 'Semua Agen' }].concat(
      AGENT_ORDER.map(function (id) { return { id: id, label: '@' + agentName(id) }; })
    );
    $('recipientChips').innerHTML = options.map(function (o) {
      return '<button type="button" class="chip' + (state.recipient === o.id ? ' active' : '') +
        '" data-recipient="' + o.id + '">' + esc(o.label) + '</button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('.chip'), function (chip) {
      chip.addEventListener('click', function () {
        state.recipient = chip.getAttribute('data-recipient');
        renderChips();
        $('composerInput').focus();
      });
    });
  }

  function statusChip(status) {
    return '<span class="status ' + esc(status) + '">' + esc(status.replace(/_/g, ' ')) + '</span>';
  }

  function renderTasks() {
    var box = $('tab-tugas');
    if (!state.tasks.length) { box.innerHTML = '<div class="empty">Belum ada tugas.</div>'; return; }
    box.innerHTML = state.tasks.map(function (t) {
      return '<button class="task" data-task="' + esc(t.id) + '">' +
        '<div class="task-top"><span class="task-id">' + esc(t.id) + '</span>' + statusChip(t.status) +
        '<span class="msg-to">' + esc(t.scope) + '</span></div>' +
        '<div class="task-title">' + esc(t.title) + '</div>' +
        '<div class="task-meta">Untuk ' + esc(agentName(t.recipient_id)) + ' · dibuat ' +
        esc(agentName(t.created_by)) + ' · ' + fmtTime(t.created_at) +
        (t.lease_owner ? ' · lease ' + esc(agentName(t.lease_owner)) : '') +
        (t.retry_count ? ' · retry ' + t.retry_count + '/' + (t.max_retries || 3) : '') + '</div></button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.task'), function (el) {
      el.addEventListener('click', function () { openTask(el.getAttribute('data-task')); });
    });
  }

  function openTask(id) {
    var t = state.tasks.find(function (x) { return x.id === id; });
    if (!t) return;
    var html = '<span class="task-id">' + esc(t.id) + '</span> ' + statusChip(t.status) +
      '<h3>' + esc(t.title) + '</h3>' +
      '<div class="meta">Untuk ' + esc(agentName(t.recipient_id)) + ' · wilayah ' + esc(t.scope) +
      ' · dibuat ' + esc(agentName(t.created_by)) + ' · ' + fmtTime(t.created_at) + '</div>';
    if (t.detail) html += '<div class="detail">' + renderBody(t.detail) + '</div>';
    if (t.result_url) html += '<div class="meta">Hasil: <a href="' + esc(t.result_url) + '" target="_blank" rel="noopener">' + esc(t.result_url) + '</a></div>';
    if (t.reason) html += '<div class="meta">Alasan: ' + esc(t.reason) + '</div>';
    if (Array.isArray(t.history) && t.history.length) {
      html += '<h2 class="section">Riwayat</h2>' + t.history.map(function (h) {
        var when = h.at || h.time || h.created_at || '';
        var what = h.status || h.action || h.note || JSON.stringify(h);
        return '<div class="history-item">' + esc(what) + (when ? ' · ' + fmtTime(when) : '') + '</div>';
      }).join('');
    }
    if (t.status === 'menunggu_persetujuan') {
      html += '<button class="approve-btn" id="approveBtn">Setujui — tandai selesai</button>';
    }
    $('taskModalBody').innerHTML = html;
    $('taskModal').classList.remove('hidden');
    var btn = $('approveBtn');
    if (btn) btn.addEventListener('click', function () { approveTask(t.id, btn); });
  }

  function renderAgents() {
    var html = AGENT_ORDER.map(function (id) {
      var a = state.agents[id];
      if (!a) return '';
      var scopes = (a.scopes || []).map(function (s) {
        return '<span class="scope">' + esc(s) + '</span>';
      }).join('');
      return '<div class="agent-card">' + avatarHtml(id) +
        '<div><div class="agent-name" style="color:' + esc(a.color) + '">' + esc(a.display_name) + '</div>' +
        '<div class="agent-role">' + esc(a.role) + '</div>' +
        '<div class="scopes">' + scopes + '</div>' +
        '<div class="agent-role">' + (a.last_seen_at ? 'Terakhir aktif ' + fmtTime(a.last_seen_at) : 'Heartbeat belum tercatat') + '</div></div></div>';
    }).join('');
    $('tab-agen').innerHTML = html || '<div class="empty">Data agen belum termuat.</div>';
  }

  function renderAll() {
    renderBadge(); renderDashboard(); renderMessages(); renderTasks(); renderAgents();
  }

  // ---------- data ----------
  function loadData() {
    return fetch('/api/data').then(function (res) {
      if (res.status === 401) { showLogin(); throw new Error('unauth'); }
      return res.json();
    }).then(function (data) {
      if (!data.ok) throw new Error(data.error || 'gagal');
      state.agents = {};
      data.agents.forEach(function (a) { state.agents[a.agent_id] = a; });
      state.messages = data.messages;
      state.tasks = data.tasks;
      state.approvals = data.approvals || [];
      state.audit = data.audit || [];
      $('app').classList.remove('hidden');
      $('login').classList.add('hidden');
      renderChips();
      renderAll();
      state.loaded = true;
    });
  }

  function showLogin() {
    $('app').classList.add('hidden');
    $('login').classList.remove('hidden');
    $('loginAvatars').innerHTML = AGENT_ORDER.map(function (id) {
      return '<img src="' + window.AVATARS[id] + '" alt="">';
    }).join('');
  }

  function approveTask(id, btn) {
    if (!confirm('Setujui tugas ' + id + ' dan tandai selesai?')) return;
    btn.disabled = true; btn.textContent = 'Menyimpan…';
    fetch('/api/approve', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task_id: id })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (!data.ok) { alert(data.error || 'Gagal.'); btn.disabled = false; btn.textContent = 'Setujui — tandai selesai'; return; }
      $('taskModal').classList.add('hidden');
      loadData();
    }).catch(function () {
      alert('Gagal menghubungi server.');
      btn.disabled = false; btn.textContent = 'Setujui — tandai selesai';
    });
  }

  // ---------- events ----------
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginError').textContent = '';
    fetch('/api/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: $('pinInput').value })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (!data.ok) { $('loginError').textContent = data.error || 'PIN salah.'; return; }
      $('pinInput').value = '';
      loadData().then(function () { if (window.__startStream) window.__startStream(); });
    }).catch(function () { $('loginError').textContent = 'Gagal menghubungi server.'; });
  });

  $('composerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('composerInput');
    var body = input.value.trim();
    if (!body) return;
    input.disabled = true;
    fetch('/api/message', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient_id: state.recipient, body: body })
    }).then(function (res) { return res.json(); }).then(function (data) {
      input.disabled = false;
      if (!data.ok) { alert(data.error || 'Pesan gagal terkirim.'); return; }
      input.value = '';
      loadData().then(function () { window.scrollTo(0, document.body.scrollHeight); });
    }).catch(function () {
      input.disabled = false;
      alert('Pesan gagal terkirim.');
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('#bottomNav button'), function (btn) {
    btn.addEventListener('click', function () {
      state.tab = btn.getAttribute('data-tab');
      Array.prototype.forEach.call(document.querySelectorAll('#bottomNav button'), function (b) {
        b.classList.toggle('active', b === btn);
      });
      ['dashboard', 'obrolan', 'tugas', 'agen'].forEach(function (t) {
        $('tab-' + t).classList.toggle('hidden', t !== state.tab);
      });
      if (state.tab === 'obrolan') window.scrollTo(0, document.body.scrollHeight);
      else window.scrollTo(0, 0);
    });
  });

  $('taskModalClose').addEventListener('click', function () { $('taskModal').classList.add('hidden'); });
  $('taskModal').addEventListener('click', function (e) {
    if (e.target === $('taskModal')) $('taskModal').classList.add('hidden');
  });

  $('avatarStack').innerHTML = AGENT_ORDER.map(function (id) {
    return '<img src="' + window.AVATARS[id] + '" alt="">';
  }).join('');

  // Streaming: server pushes Supabase Realtime changes over SSE;
  // each change triggers a data refetch. EventSource reconnects itself
  // when the server closes the stream (~55s). Polling stays as fallback.
  var streamStarted = false;
  function startStream() {
    if (streamStarted || !window.EventSource) return;
    streamStarted = true;
    var es = new EventSource('/api/stream');
    var pending = null;
    es.addEventListener('change', function () {
      if (pending) return;
      pending = setTimeout(function () {
        pending = null;
        if (state.loaded) loadData().catch(function () {});
      }, 300);
    });
  }

  window.__startStream = startStream;
  loadData().then(startStream).catch(function () { /* login screen already shown on 401 */ });
  setInterval(function () { if (state.loaded) loadData().catch(function () {}); }, 30000);
})();
