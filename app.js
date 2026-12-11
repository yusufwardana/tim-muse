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
  var SETTINGS_KEY = 'ops_hub_settings';
  var DEFAULT_SETTINGS = {
    channelName: 'ops-hub',
    channelSub: 'Hub Operasional · Dalijo · Jaino · Samidi · Marpuah',
    defaultTab: 'obrolan',
    pollSeconds: 15,
    showPulse: true,
    notifEnabled: false
  };
  var state = {
    agents: {},
    messages: [],
    hasMoreMessages: false,
    tasks: [],
    recipient: 'semua',
    chatFilter: 'semua',
    taskFilter: 'semua',
    taskQuery: '',
    tab: 'obrolan',
    loaded: false,
    loading: false,
    loadingMore: false,
    token: '',
    needsSetup: false,
    notifEnabled: false,
    knownWaitingIds: {},
    stream: null,
    pollTimer: null,
    settings: Object.assign({}, DEFAULT_SETTINGS)
  };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safeColor(c) {
    var s = String(c || '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : '#5865f2';
  }
  function safeUrl(u) {
    try {
      var parsed = new URL(String(u || '').trim());
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? parsed.href : '';
    } catch (_) {
      return '';
    }
  }
  function agentName(id) {
    if (id === 'semua') return 'Semua Agen';
    if (id === 'owner') return 'Founder';
    var a = state.agents[id];
    return a ? a.display_name : id;
  }
  function avatarHtml(id, cls) {
    var src = window.AVATARS && window.AVATARS[id];
    if (src) return '<img class="' + (cls || 'avatar') + '" src="' + src + '" alt="">';
    var a = state.agents[id];
    var color = safeColor(a && a.color);
    var initial = agentName(id).charAt(0).toUpperCase();
    return '<div class="avatar-fallback" style="background:' + color + '">' + esc(initial) + '</div>';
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

  function switchTab(tabName) {
    state.tab = tabName;
    Array.prototype.forEach.call(document.querySelectorAll('#bottomNav button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
    });
    ['dashboard', 'obrolan', 'tugas', 'agen'].forEach(function (t) {
      $('tab-' + t).classList.toggle('hidden', t !== tabName);
    });
    if (tabName === 'obrolan') window.scrollTo(0, document.body.scrollHeight);
    else window.scrollTo(0, 0);
  }

  function loadSettings() {
    var s = Object.assign({}, DEFAULT_SETTINGS);
    try {
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.channelName === 'string' && parsed.channelName.trim()) {
            s.channelName = parsed.channelName.trim().slice(0, 40);
          }
          if (typeof parsed.channelSub === 'string') {
            s.channelSub = parsed.channelSub.trim().slice(0, 80);
          }
          if (['obrolan', 'dashboard', 'tugas', 'agen'].indexOf(parsed.defaultTab) >= 0) {
            s.defaultTab = parsed.defaultTab;
          }
          if ([10, 15, 30, 60].indexOf(Number(parsed.pollSeconds)) >= 0) {
            s.pollSeconds = Number(parsed.pollSeconds);
          }
          if (typeof parsed.showPulse === 'boolean') s.showPulse = parsed.showPulse;
          if (typeof parsed.notifEnabled === 'boolean') s.notifEnabled = parsed.notifEnabled;
        }
      }
    } catch (_) {}
    state.settings = s;
    state.notifEnabled = s.notifEnabled;
  }

  function saveSettings(next) {
    state.settings = Object.assign({}, DEFAULT_SETTINGS, next);
    state.notifEnabled = state.settings.notifEnabled;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch (_) {}
    applySettings();
    restartPolling();
  }

  function applySettings() {
    var chEl = document.querySelector('header .channel');
    var subEl = document.querySelector('header .channel-sub');
    if (chEl) {
      chEl.textContent = state.settings.channelName || DEFAULT_SETTINGS.channelName;
      chEl.classList.toggle('no-pulse', !state.settings.showPulse);
    }
    if (subEl) {
      subEl.textContent = state.settings.channelSub;
    }
    updateNotifBtn();
  }

  function restartPolling() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    var ms = (state.settings.pollSeconds || 15) * 1000;
    state.pollTimer = setInterval(function () {
      if (state.loaded && !state.loading) loadData().catch(function () {});
    }, ms);
  }

  function openSettingsModal() {
    $('setChannelName').value = state.settings.channelName;
    $('setChannelSub').value = state.settings.channelSub;
    $('setDefaultTab').value = state.settings.defaultTab;
    $('setPollSeconds').value = String(state.settings.pollSeconds);
    $('setShowPulse').checked = Boolean(state.settings.showPulse);
    $('setNotifEnabled').checked = Boolean(state.notifEnabled);
    $('settingsStatus').textContent = '';
    $('settingsModal').classList.remove('hidden');
  }

  // ---------- notifications ----------
  function updateNotifBtn() {
    var btn = $('notifBtn');
    if (!btn) return;
    if (!('Notification' in window)) {
      btn.classList.add('hidden');
      return;
    }
    state.notifEnabled = Notification.permission === 'granted' && state.notifEnabled;
    btn.classList.toggle('active', state.notifEnabled);
    btn.title = state.notifEnabled ? 'Notifikasi tugas aktif' : 'Aktifkan notifikasi tugas baru';
  }

  function notifyWaitingTasks(tasks) {
    var waiting = tasks.filter(function (t) { return t.status === 'menunggu_persetujuan'; });
    if (!state.loaded) {
      waiting.forEach(function (t) { state.knownWaitingIds[t.id] = true; });
      return;
    }
    var newlyWaiting = waiting.filter(function (t) { return !state.knownWaitingIds[t.id]; });
    waiting.forEach(function (t) { state.knownWaitingIds[t.id] = true; });
    if (!state.notifEnabled || !newlyWaiting.length || !('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }
    newlyWaiting.forEach(function (t) {
      try {
        var n = new Notification('Tim Muse · Menunggu Persetujuan', {
          body: t.id + ': ' + t.title
        });
        n.onclick = function () {
          window.focus();
          switchTab('tugas');
          openTask(t.id);
        };
      } catch (_) {}
    });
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
    var waitingList = state.tasks.filter(function (t) { return t.status === 'menunggu_persetujuan'; });
    var waiting = waitingList.length;
    var working = (counts['dikerjakan'] || 0) + (counts['diambil'] || 0) + (counts['baru'] || 0);
    var done = counts['selesai'] || 0;
    var html = '<div class="stat-grid">' +
      stat(waiting, 'Menunggu persetujuan') +
      stat(working, 'Tugas berjalan') +
      stat(done, 'Tugas selesai') +
      stat(state.messages.length, 'Pesan dimuat') +
      '</div>';

    if (waitingList.length) {
      html += '<h2 class="section">Perlu persetujuan</h2>';
      waitingList.forEach(function (t) {
        html += '<div class="quick-approval">' +
          '<div class="quick-approval-info">' +
          '<span class="task-id">' + esc(t.id) + '</span> ' + statusChip(t.status) +
          '<div class="quick-approval-title">' + esc(t.title) + '</div>' +
          '<div class="task-meta">' + esc(agentName(t.recipient_id)) + ' · ' + esc(t.scope) + '</div>' +
          '</div>' +
          '<div class="quick-approval-actions">' +
          '<button type="button" class="ghost-btn dash-open-task" data-task="' + esc(t.id) + '">Tinjau</button>' +
          '</div></div>';
      });
    }

    html += '<h2 class="section">Aktivitas terakhir</h2>';
    var recent = state.messages.slice(-8).reverse();
    if (!recent.length) html += '<div class="empty">Belum ada aktivitas.</div>';
    recent.forEach(function (m) {
      html += '<div class="activity-item">' + avatarHtml(m.sender_id) +
        '<div><b>' + esc(agentName(m.sender_id)) + '</b> → ' + esc(agentName(m.recipient_id)) +
        '<div>' + esc(truncate(m.body, 110)) + '</div></div>' +
        '<span class="when">' + fmtTime(m.created_at) + '</span></div>';
    });
    var dash = $('tab-dashboard');
    dash.innerHTML = html;
    Array.prototype.forEach.call(dash.querySelectorAll('.dash-open-task'), function (btn) {
      btn.addEventListener('click', function () {
        openTask(btn.getAttribute('data-task'));
      });
    });
    function stat(n, label) {
      return '<div class="stat"><div class="num">' + n + '</div><div class="label">' + label + '</div></div>';
    }
    function truncate(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }
  }

  function renderChatFilters() {
    var options = [{ id: 'semua', label: 'Semua' }].concat(
      AGENT_ORDER.map(function (id) { return { id: id, label: agentName(id) }; }),
      [{ id: 'owner', label: 'Founder' }]
    );
    var box = $('chatFilters');
    box.innerHTML = options.map(function (o) {
      return '<button type="button" class="chip' + (state.chatFilter === o.id ? ' active' : '') +
        '" data-chat-filter="' + esc(o.id) + '">' + esc(o.label) + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (chip) {
      chip.addEventListener('click', function () {
        state.chatFilter = chip.getAttribute('data-chat-filter');
        renderChatFilters();
        renderMessages();
      });
    });
  }

  function renderMessages() {
    var wrap = $('loadMoreWrap');
    if (wrap) wrap.classList.toggle('hidden', !state.hasMoreMessages);
    var box = $('messages');
    var list = state.messages.filter(function (m) {
      if (state.chatFilter === 'semua') return true;
      return m.sender_id === state.chatFilter || m.recipient_id === state.chatFilter;
    });
    if (!list.length) {
      box.innerHTML = '<div class="empty">Belum ada pesan' + (state.chatFilter === 'semua' ? '.' : ' untuk filter ini.') + '</div>';
      return;
    }
    var nearBottom = window.innerHeight + window.scrollY > document.body.scrollHeight - 240;
    box.innerHTML = list.map(function (m) {
      var to = m.recipient_id === 'semua'
        ? '<span class="msg-to">ke semua</span>'
        : '<span class="msg-to">ke ' + esc(agentName(m.recipient_id)) + '</span>';
      var a = state.agents[m.sender_id];
      var nameColor = a ? ' style="color:' + safeColor(a.color) + '"' : '';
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
    Array.prototype.forEach.call(document.querySelectorAll('#recipientChips .chip'), function (chip) {
      chip.addEventListener('click', function () {
        state.recipient = chip.getAttribute('data-recipient');
        renderChips();
        $('composerInput').focus();
      });
    });
  }

  function statusChip(status) {
    var raw = String(status || '');
    var cls = raw.replace(/[^a-z0-9_-]/gi, '');
    return '<span class="status ' + cls + '">' + esc(raw.replace(/_/g, ' ')) + '</span>';
  }

  function renderTaskFilters() {
    var filters = [
      { id: 'semua', label: 'Semua' },
      { id: 'menunggu_persetujuan', label: 'Menunggu' },
      { id: 'berjalan', label: 'Berjalan' },
      { id: 'selesai', label: 'Selesai' },
      { id: 'ditolak', label: 'Ditolak' }
    ];
    var box = $('taskFilters');
    box.innerHTML = filters.map(function (f) {
      return '<button type="button" class="chip' + (state.taskFilter === f.id ? ' active' : '') +
        '" data-task-filter="' + f.id + '">' + esc(f.label) + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('.chip'), function (chip) {
      chip.addEventListener('click', function () {
        state.taskFilter = chip.getAttribute('data-task-filter');
        renderTaskFilters();
        renderTasks();
      });
    });
  }

  function renderTasks() {
    var box = $('taskList');
    var q = state.taskQuery.toLowerCase();
    var filtered = state.tasks.filter(function (t) {
      if (state.taskFilter === 'menunggu_persetujuan' && t.status !== 'menunggu_persetujuan') return false;
      if (state.taskFilter === 'berjalan' && ['baru', 'diambil', 'dikerjakan'].indexOf(t.status) < 0) return false;
      if (state.taskFilter === 'selesai' && t.status !== 'selesai') return false;
      if (state.taskFilter === 'ditolak' && ['ditolak', 'terblokir'].indexOf(t.status) < 0) return false;
      if (q) {
        var hay = (t.id + ' ' + t.title + ' ' + t.scope + ' ' + agentName(t.recipient_id)).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    if (!filtered.length) {
      box.innerHTML = '<div class="empty">Tidak ada tugas yang cocok.</div>';
      return;
    }
    box.innerHTML = filtered.map(function (t) {
      return '<button class="task" data-task="' + esc(t.id) + '">' +
        '<div class="task-top"><span class="task-id">' + esc(t.id) + '</span>' + statusChip(t.status) +
        '<span class="msg-to">' + esc(t.scope) + '</span></div>' +
        '<div class="task-title">' + esc(t.title) + '</div>' +
        '<div class="task-meta">Untuk ' + esc(agentName(t.recipient_id)) + ' · dibuat ' +
        esc(agentName(t.created_by)) + ' · ' + fmtTime(t.created_at) + '</div></button>';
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
    if (t.result_url) {
      var href = safeUrl(t.result_url);
      html += href
        ? '<div class="meta">Hasil: <a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + esc(t.result_url) + '</a></div>'
        : '<div class="meta">Hasil: ' + esc(t.result_url) + '</div>';
    }
    if (t.reason) html += '<div class="meta">Alasan: ' + esc(t.reason) + '</div>';
    if (Array.isArray(t.history) && t.history.length) {
      html += '<h2 class="section">Riwayat</h2>' + t.history.map(function (h) {
        var when = h.at || h.time || h.created_at || '';
        var what = h.status || h.action || h.note || JSON.stringify(h);
        var note = h.note && h.status ? ' (' + h.note + ')' : '';
        return '<div class="history-item">' + esc(what + note) + (when ? ' · ' + fmtTime(when) : '') + '</div>';
      }).join('');
    }
    if (t.status === 'menunggu_persetujuan') {
      html += '<button class="approve-btn" id="approveBtn">Setujui — tandai selesai</button>' +
        '<div class="reject-box">' +
        '<textarea id="rejectReason" rows="2" placeholder="Catatan revisi atau alasan penolakan…" maxlength="500"></textarea>' +
        '<div class="reject-actions">' +
        '<button type="button" class="revisi-btn" id="revisiBtn">Minta Revisi</button>' +
        '<button type="button" class="reject-btn" id="rejectBtn">Tolak Tugas</button>' +
        '</div></div>' +
        '<div id="approveError" class="error"></div>';
    }
    $('taskModalBody').innerHTML = html;
    $('taskModal').classList.remove('hidden');
    var btn = $('approveBtn');
    if (btn) btn.addEventListener('click', function () { approveTask(t.id, btn); });
    var revBtn = $('revisiBtn');
    if (revBtn) revBtn.addEventListener('click', function () { rejectTask(t.id, 'revisi', revBtn); });
    var rejBtn = $('rejectBtn');
    if (rejBtn) rejBtn.addEventListener('click', function () { rejectTask(t.id, 'tolak', rejBtn); });
  }

  function renderAgents() {
    var html = AGENT_ORDER.map(function (id) {
      var a = state.agents[id];
      if (!a) return '';
      var activeCount = state.tasks.filter(function (t) {
        return t.recipient_id === id && ['baru', 'diambil', 'dikerjakan', 'menunggu_persetujuan'].indexOf(t.status) >= 0;
      }).length;
      var scopes = (a.scopes || []).map(function (s) {
        return '<span class="scope">' + esc(s) + '</span>';
      }).join('');
      var isActive = a.is_active !== false;
      var pollLabel = a.poll_interval_minutes ? ('Cek tiap ' + a.poll_interval_minutes + ' mnt · ') : '';
      return '<div class="agent-card">' + avatarHtml(id) +
        '<div class="agent-body"><div class="agent-head">' +
        '<div><span class="agent-name" style="color:' + safeColor(a.color) + '">' + esc(a.display_name) + '</span> ' +
        '<span class="agent-state ' + (isActive ? 'on' : 'off') + '">' + (isActive ? 'AKTIF' : 'JEDA') + '</span></div>' +
        '<button type="button" class="ghost-btn toggle-agent-btn" data-agent="' + esc(id) + '" data-next="' + (isActive ? '0' : '1') + '">' +
        (isActive ? 'Jeda' : 'Aktifkan') + '</button></div>' +
        '<div class="agent-role">' + esc(a.role) + '</div>' +
        '<div class="agent-stats">' + esc(pollLabel) + activeCount + ' tugas aktif</div>' +
        '<div class="scopes">' + scopes + '</div></div></div>';
    }).join('');
    var box = $('tab-agen');
    box.innerHTML = html || '<div class="empty">Data agen belum termuat.</div>';
    Array.prototype.forEach.call(box.querySelectorAll('.toggle-agent-btn'), function (btn) {
      btn.addEventListener('click', function () {
        toggleAgent(btn.getAttribute('data-agent'), btn.getAttribute('data-next') === '1', btn);
      });
    });
  }

  function renderAll() {
    renderBadge();
    renderDashboard();
    renderChatFilters();
    renderMessages();
    renderTaskFilters();
    renderTasks();
    renderAgents();
  }

  // ---------- data & stream ----------
  function getToken() { return state.token || ''; }
  function setToken(tok) { state.token = tok || ''; }
  function authHeaders(extra) {
    var h = extra ? Object.assign({}, extra) : {};
    var tok = getToken();
    if (tok) h['Authorization'] = 'Bearer ' + tok;
    return h;
  }

  function connectStream() {
    if (state.stream || !state.loaded) return;
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var handle = { aborted: false, controller: controller, timer: null };
    state.stream = handle;

    if (typeof fetch !== 'function' || typeof TextDecoder === 'undefined') return;

    fetch('/api/stream', {
      headers: authHeaders(),
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (res.status === 401) {
        handle.aborted = true;
        disconnectStream();
        return null;
      }
      if (!res.ok || !res.body || !res.body.getReader) {
        throw new Error('stream_unavailable');
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buffer = '';

      function pump() {
        return reader.read().then(function (chunk) {
          if (handle.aborted || chunk.done) return;
          buffer += decoder.decode(chunk.value, { stream: true });
          var events = buffer.split('\n\n');
          buffer = events.pop() || '';
          var hasUpdate = events.some(function (ev) {
            return /(?:^|\n)event:\s*update(?:\n|$)/.test(ev);
          });
          if (hasUpdate && state.loaded && !state.loading) {
            loadData().catch(function () {});
          }
          return pump();
        });
      }
      return pump();
    }).catch(function () {
      // Reconnect handled in finally below unless aborted.
    }).finally(function () {
      if (state.stream === handle && !handle.aborted && state.loaded) {
        handle.timer = setTimeout(function () {
          if (state.stream === handle) state.stream = null;
          connectStream();
        }, 5000);
      } else if (state.stream === handle) {
        state.stream = null;
      }
    });
  }

  function disconnectStream() {
    if (!state.stream) return;
    state.stream.aborted = true;
    if (state.stream.timer) clearTimeout(state.stream.timer);
    if (state.stream.controller) {
      try { state.stream.controller.abort(); } catch (_) {}
    }
    state.stream = null;
  }

  function loadData() {
    state.loading = true;
    return fetch('/api/data', { headers: authHeaders() }).then(function (res) {
      if (res.status === 401) {
        return res.json().catch(function () { return {}; }).then(function (errData) {
          state.loaded = false;
          setToken('');
          disconnectStream();
          showLogin(Boolean(errData && errData.needs_setup));
          return null;
        });
      }
      return res.json();
    }).then(function (data) {
      if (!data) return false;
      if (!data.ok) throw new Error(data.error || 'Gagal memuat data hub.');
      state.agents = {};
      data.agents.forEach(function (a) { state.agents[a.agent_id] = a; });
      if (state.messages.length && data.messages.length && new Date(state.messages[0].created_at) < new Date(data.messages[0].created_at)) {
        var seen = {};
        var merged = state.messages.concat(data.messages).filter(function (m) {
          if (seen[m.id]) return false;
          seen[m.id] = true;
          return true;
        }).sort(function (a, b) { return new Date(a.created_at) - new Date(b.created_at); });
        state.messages = merged;
      } else {
        state.messages = data.messages;
        state.hasMoreMessages = Boolean(data.has_more);
      }
      var isFirstLoad = !state.loaded;
      notifyWaitingTasks(data.tasks);
      state.tasks = data.tasks;
      $('app').classList.remove('hidden');
      $('login').classList.add('hidden');
      renderChips();
      renderAll();
      updateNotifBtn();
      state.loaded = true;
      if (isFirstLoad && state.settings.defaultTab && state.settings.defaultTab !== state.tab) {
        switchTab(state.settings.defaultTab);
      }
      connectStream();
      return true;
    }).finally(function () {
      state.loading = false;
    });
  }

  function loadOlderMessages() {
    if (state.loadingMore || !state.messages.length) return;
    var btn = $('loadMoreBtn');
    var oldest = state.messages[0].created_at;
    state.loadingMore = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Memuat…'; }
    fetch('/api/data?before=' + encodeURIComponent(oldest), { headers: authHeaders() })
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data.ok || !Array.isArray(data.messages)) return;
        var seen = {};
        state.messages.forEach(function (m) { seen[m.id] = true; });
        var older = data.messages.filter(function (m) { return !seen[m.id]; });
        state.messages = older.concat(state.messages);
        state.hasMoreMessages = Boolean(data.has_more);
        renderMessages();
      })
      .catch(function () {})
      .finally(function () {
        state.loadingMore = false;
        if (btn) { btn.disabled = false; btn.textContent = 'Muat pesan lebih lama'; }
      });
  }

  function showLogin(needsSetup, errorMsg) {
    state.needsSetup = Boolean(needsSetup);
    var desc = document.querySelector('.login-card p');
    var btn = document.querySelector('#loginForm button[type="submit"]');
    var input = $('pinInput');
    if (state.needsSetup) {
      if (desc) desc.textContent = 'Buat PIN Founder baru (4–12 karakter) untuk mengaktifkan akses.';
      if (btn) btn.textContent = 'Simpan PIN';
      if (input) input.placeholder = 'PIN Baru';
    } else {
      if (desc) desc.textContent = 'Masuk dengan PIN Founder.';
      if (btn) btn.textContent = 'Masuk';
      if (input) input.placeholder = 'PIN';
    }
    if (errorMsg) $('loginError').textContent = errorMsg;
    $('taskModal').classList.add('hidden');
    if ($('settingsModal')) $('settingsModal').classList.add('hidden');
    $('app').classList.add('hidden');
    $('login').classList.remove('hidden');
    $('loginAvatars').innerHTML = AGENT_ORDER.map(function (id) {
      return '<img src="' + window.AVATARS[id] + '" alt="">';
    }).join('');
  }

  function approveTask(id, btn) {
    var errBox = $('approveError');
    if (errBox) errBox.textContent = '';
    if (btn.getAttribute('data-confirm') !== '1') {
      btn.setAttribute('data-confirm', '1');
      btn.textContent = 'Klik lagi untuk konfirmasi — Setujui?';
      setTimeout(function () {
        if (btn && !btn.disabled && btn.getAttribute('data-confirm') === '1') {
          btn.removeAttribute('data-confirm');
          btn.textContent = 'Setujui — tandai selesai';
        }
      }, 4000);
      return;
    }
    btn.removeAttribute('data-confirm');
    btn.disabled = true; btn.textContent = 'Menyimpan…';
    fetch('/api/approve', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }),
      body: JSON.stringify({ task_id: id })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (!data.ok) {
        if (errBox) errBox.textContent = data.error || 'Gagal menyetujui tugas.';
        btn.disabled = false; btn.textContent = 'Setujui — tandai selesai';
        return;
      }
      $('taskModal').classList.add('hidden');
      loadData().catch(function () {});
    }).catch(function () {
      if (errBox) errBox.textContent = 'Gagal menghubungi server.';
      btn.disabled = false; btn.textContent = 'Setujui — tandai selesai';
    });
  }

  function rejectTask(id, action, btn) {
    var errBox = $('approveError');
    var reasonInput = $('rejectReason');
    if (errBox) errBox.textContent = '';
    var reason = reasonInput ? reasonInput.value.trim() : '';
    if (!reason) {
      if (errBox) errBox.textContent = 'Isi catatan revisi atau alasan penolakan terlebih dahulu.';
      if (reasonInput) reasonInput.focus();
      return;
    }
    var orig = btn.textContent;
    btn.disabled = true; btn.textContent = 'Menyimpan…';
    fetch('/api/reject', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }),
      body: JSON.stringify({ task_id: id, action: action, reason: reason })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (!data.ok) {
        if (errBox) errBox.textContent = data.error || 'Gagal menyimpan perubahan.';
        btn.disabled = false; btn.textContent = orig;
        return;
      }
      $('taskModal').classList.add('hidden');
      loadData().catch(function () {});
    }).catch(function () {
      if (errBox) errBox.textContent = 'Gagal menghubungi server.';
      btn.disabled = false; btn.textContent = orig;
    });
  }

  function toggleAgent(agentId, nextActive, btn) {
    btn.disabled = true;
    fetch('/api/agents', {
      method: 'PATCH',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }),
      body: JSON.stringify({ agent_id: agentId, is_active: nextActive })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (!data.ok) { btn.disabled = false; return; }
      loadData().catch(function () {});
    }).catch(function () { btn.disabled = false; });
  }

  // ---------- events ----------
  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginError').textContent = '';
    var submitBtn = $('loginForm').querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    var endpoint = state.needsSetup ? '/api/setup-pin' : '/api/login';
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
      body: JSON.stringify({ pin: $('pinInput').value })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (submitBtn) submitBtn.disabled = false;
      if (!data.ok) {
        if (data.needs_setup) showLogin(true);
        $('loginError').textContent = data.error || 'PIN salah.';
        return;
      }
      state.needsSetup = false;
      if (data.token) setToken(data.token);
      $('pinInput').value = '';
      loadData().catch(function (err) {
        showLogin(false, (err && err.message) || 'Gagal memuat data hub.');
      });
    }).catch(function () {
      if (submitBtn) submitBtn.disabled = false;
      $('loginError').textContent = 'Gagal menghubungi server.';
    });
  });

  $('logoutBtn').addEventListener('click', function () {
    fetch('/api/logout', {
      method: 'POST',
      headers: authHeaders({ 'X-Requested-With': 'fetch' })
    }).catch(function () {}).finally(function () {
      state.loaded = false;
      setToken('');
      disconnectStream();
      showLogin(false);
    });
  });

  $('notifBtn').addEventListener('click', function () {
    if (!('Notification' in window)) return;
    if (state.notifEnabled) {
      saveSettings(Object.assign({}, state.settings, { notifEnabled: false }));
      return;
    }
    if (Notification.permission === 'granted') {
      saveSettings(Object.assign({}, state.settings, { notifEnabled: true }));
      return;
    }
    Notification.requestPermission().then(function (perm) {
      saveSettings(Object.assign({}, state.settings, { notifEnabled: perm === 'granted' }));
    }).catch(function () {});
  });

  $('settingsBtn').addEventListener('click', openSettingsModal);
  $('settingsModalClose').addEventListener('click', function () { $('settingsModal').classList.add('hidden'); });
  $('settingsModal').addEventListener('click', function (e) {
    if (e.target === $('settingsModal')) $('settingsModal').classList.add('hidden');
  });

  $('settingsForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var channelName = $('setChannelName').value.trim().slice(0, 40) || DEFAULT_SETTINGS.channelName;
    var channelSub = $('setChannelSub').value.trim().slice(0, 80);
    var defaultTab = $('setDefaultTab').value;
    var pollSeconds = Number($('setPollSeconds').value) || 15;
    var showPulse = Boolean($('setShowPulse').checked);
    var wantNotif = Boolean($('setNotifEnabled').checked);

    function commit(notifOk) {
      saveSettings({
        channelName: channelName,
        channelSub: channelSub,
        defaultTab: defaultTab,
        pollSeconds: pollSeconds,
        showPulse: showPulse,
        notifEnabled: notifOk
      });
      $('setNotifEnabled').checked = state.notifEnabled;
      $('settingsStatus').textContent = 'Pengaturan disimpan.';
    }

    if (wantNotif && 'Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().then(function (perm) {
        commit(perm === 'granted');
      }).catch(function () { commit(false); });
    } else {
      commit(wantNotif && ('Notification' in window) && Notification.permission === 'granted');
    }
  });

  $('resetSettingsBtn').addEventListener('click', function () {
    saveSettings(DEFAULT_SETTINGS);
    openSettingsModal();
    $('settingsStatus').textContent = 'Pengaturan dikembalikan ke default.';
  });

  $('loadMoreBtn').addEventListener('click', loadOlderMessages);

  $('taskSearch').addEventListener('input', function (e) {
    state.taskQuery = e.target.value.trim();
    renderTasks();
  });

  $('toggleCreateTaskBtn').addEventListener('click', function () {
    $('createTaskForm').classList.toggle('hidden');
    if (!$('createTaskForm').classList.contains('hidden')) $('newTaskTitle').focus();
  });

  $('cancelCreateTaskBtn').addEventListener('click', function () {
    $('createTaskForm').classList.add('hidden');
    $('createTaskError').textContent = '';
  });

  $('createTaskForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var errEl = $('createTaskError');
    errEl.textContent = '';
    var submitBtn = $('createTaskForm').querySelector('button[type="submit"]');
    var title = $('newTaskTitle').value.trim();
    var recipient = $('newTaskRecipient').value;
    var scope = $('newTaskScope').value.trim();
    var detail = $('newTaskDetail').value.trim();
    if (!title || !scope) {
      errEl.textContent = 'Judul dan wilayah tugas wajib diisi.';
      return;
    }
    if (submitBtn) submitBtn.disabled = true;
    fetch('/api/tasks', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }),
      body: JSON.stringify({ title: title, recipient_id: recipient, scope: scope, detail: detail })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (submitBtn) submitBtn.disabled = false;
      if (!data.ok) {
        errEl.textContent = data.error || 'Tugas gagal dibuat.';
        return;
      }
      $('newTaskTitle').value = '';
      $('newTaskScope').value = '';
      $('newTaskDetail').value = '';
      $('createTaskForm').classList.add('hidden');
      loadData().catch(function () {});
    }).catch(function () {
      if (submitBtn) submitBtn.disabled = false;
      errEl.textContent = 'Gagal menghubungi server.';
    });
  });

  $('composerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('composerInput');
    var submitBtn = $('composerForm').querySelector('button[type="submit"]');
    var note = document.querySelector('.composer-note');
    var body = input.value.trim();
    if (!body) return;
    input.disabled = true;
    if (submitBtn) submitBtn.disabled = true;
    fetch('/api/message', {
      method: 'POST',
      headers: authHeaders({ 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' }),
      body: JSON.stringify({ recipient_id: state.recipient, body: body })
    }).then(function (res) { return res.json(); }).then(function (data) {
      input.disabled = false;
      if (submitBtn) submitBtn.disabled = false;
      if (!data.ok) {
        if (note) { note.textContent = data.error || 'Pesan gagal terkirim.'; note.style.color = 'var(--red)'; }
        return;
      }
      if (note) {
        note.textContent = 'Pesan dari web ini sampai ke agen lewat hub; tidak tampil di Discord. Balasan agen tampil di sini dan di Discord.';
        note.style.color = '';
      }
      input.value = '';
      loadData().then(function (ok) {
        if (ok) window.scrollTo(0, document.body.scrollHeight);
      }).catch(function () {});
      input.focus();
    }).catch(function () {
      input.disabled = false;
      if (submitBtn) submitBtn.disabled = false;
      if (note) { note.textContent = 'Pesan gagal terkirim.'; note.style.color = 'var(--red)'; }
    });
  });

  Array.prototype.forEach.call(document.querySelectorAll('#bottomNav button'), function (btn) {
    btn.addEventListener('click', function () {
      switchTab(btn.getAttribute('data-tab'));
    });
  });

  $('taskModalClose').addEventListener('click', function () { $('taskModal').classList.add('hidden'); });
  $('taskModal').addEventListener('click', function (e) {
    if (e.target === $('taskModal')) $('taskModal').classList.add('hidden');
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      $('taskModal').classList.add('hidden');
      $('settingsModal').classList.add('hidden');
    }
  });

  $('avatarStack').innerHTML = AGENT_ORDER.map(function (id) {
    return '<img src="' + window.AVATARS[id] + '" alt="">';
  }).join('');

  loadSettings();
  applySettings();
  restartPolling();

  loadData().catch(function (err) {
    showLogin(false, (err && err.message) || 'Gagal menghubungi server.');
  });
})();
