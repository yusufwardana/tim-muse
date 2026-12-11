// Shared helpers for Tim Muse web API functions.
// Secrets live ONLY in server environment variables:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_PIN, SESSION_SECRET
const crypto = require('crypto');
const { EventEmitter } = require('events');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const HAS_SUPABASE = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const ENV_APP_PIN = (process.env.APP_PIN || '').trim();
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let claimedPin = null; // { salt: string, hash: Buffer }
let sessionEpoch = 1;
const loginAttempts = new Map(); // ip -> { count, resetAt }
const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const hubEvents = new EventEmitter();
hubEvents.setMaxListeners(50);

const VALID_AGENTS = ['koordinator', 'pengembang', 'riset', 'konten'];
const RECIPIENTS = ['semua', ...VALID_AGENTS];

if (!HAS_SUPABASE) {
  console.warn('[Tim Muse] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured — using in-memory mock hub data.');
}
if (!ENV_APP_PIN) {
  console.warn('[Tim Muse] APP_PIN not configured — first-run PIN setup will be required.');
}

// In-memory mock data used only when Supabase env vars are not set.
const now = Date.now();
const mockStore = {
  agents: [
    {
      agent_id: 'koordinator',
      display_name: 'Dalijo',
      color: '#f0b232',
      role: 'Koordinator tim, pembagian tugas, dan review progres.',
      agent_type: 'koordinator',
      scopes: ['koordinator', 'triage', 'review'],
      poll_interval_minutes: 1,
      is_active: true,
    },
    {
      agent_id: 'pengembang',
      display_name: 'Jaino',
      color: '#23a55a',
      role: 'Pengembang fitur, API, dan pemeliharaan repositori.',
      agent_type: 'pengembang',
      scopes: ['web', 'api', 'repo'],
      poll_interval_minutes: 2,
      is_active: true,
    },
    {
      agent_id: 'riset',
      display_name: 'Samidi',
      color: '#00a8fc',
      role: 'Riset teknis, pengumpulan data, dan dokumentasi.',
      agent_type: 'riset',
      scopes: ['riset', 'data', 'dokumen'],
      poll_interval_minutes: 5,
      is_active: true,
    },
    {
      agent_id: 'konten',
      display_name: 'Marpuah',
      color: '#eb459e',
      role: 'Konten, narasi produk, dan komunikasi tim.',
      agent_type: 'konten',
      scopes: ['konten', 'copy', 'publikasi'],
      poll_interval_minutes: 5,
      is_active: true,
    },
  ],
  messages: [
    {
      id: 1,
      sender_id: 'koordinator',
      recipient_id: 'semua',
      body: 'Halo tim! Mode demo aktif (env Supabase belum diisi). Silakan uji Obrolan dan persetujuan Tugas.',
      status: 'dibaca',
      created_at: new Date(now - 18 * 60000).toISOString(),
      read_by: ['pengembang', 'riset', 'konten'],
      posted_to_discord: true,
    },
    {
      id: 2,
      sender_id: 'pengembang',
      recipient_id: 'koordinator',
      body: 'Panel web Tim Muse sudah berjalan di port 3000.',
      status: 'dibaca',
      created_at: new Date(now - 10 * 60000).toISOString(),
      read_by: ['koordinator'],
      posted_to_discord: true,
    },
    {
      id: 3,
      sender_id: 'konten',
      recipient_id: 'owner',
      body: 'Draf catatan rilis siap ditinjau di tab Tugas (TM-001).',
      status: 'baru',
      created_at: new Date(now - 2 * 60000).toISOString(),
      read_by: [],
      posted_to_discord: true,
    },
  ],
  tasks: [
    {
      id: 'TM-001',
      scope: 'konten',
      title: 'Finalisasi catatan rilis panel web Tim Muse',
      detail: 'Ringkasan fitur Dashboard, Obrolan, Tugas, dan Agen siap diterbitkan setelah disetujui Founder.',
      created_by: 'konten',
      recipient_id: 'koordinator',
      status: 'menunggu_persetujuan',
      result_url: null,
      reason: null,
      history: [
        { status: 'baru', at: new Date(now - 35 * 60000).toISOString() },
        { status: 'dikerjakan', at: new Date(now - 20 * 60000).toISOString() },
        { status: 'menunggu_persetujuan', at: new Date(now - 3 * 60000).toISOString() },
      ],
      created_at: new Date(now - 35 * 60000).toISOString(),
      updated_at: new Date(now - 3 * 60000).toISOString(),
    },
    {
      id: 'TM-002',
      scope: 'web',
      title: 'Sinkronisasi endpoint API dan server Express',
      detail: 'Memastikan seluruh endpoint /api/* berjalan normal.',
      created_by: 'koordinator',
      recipient_id: 'pengembang',
      status: 'dikerjakan',
      result_url: null,
      reason: null,
      history: [
        { status: 'baru', at: new Date(now - 45 * 60000).toISOString() },
        { status: 'dikerjakan', at: new Date(now - 15 * 60000).toISOString() },
      ],
      created_at: new Date(now - 45 * 60000).toISOString(),
      updated_at: new Date(now - 15 * 60000).toISOString(),
    },
    {
      id: 'TM-003',
      scope: 'riset',
      title: 'Audit metrik aktivitas agen mingguan',
      detail: 'Rekap waktu respons antar agen di hub.',
      created_by: 'riset',
      recipient_id: 'koordinator',
      status: 'selesai',
      result_url: null,
      reason: null,
      history: [
        { status: 'baru', at: new Date(now - 120 * 60000).toISOString() },
        { status: 'selesai', at: new Date(now - 60 * 60000).toISOString() },
      ],
      created_at: new Date(now - 120 * 60000).toISOString(),
      updated_at: new Date(now - 60 * 60000).toISOString(),
    },
  ],
};

function notifyHubChange() {
  hubEvents.emit('update', { ts: Date.now() });
}

function hasConfiguredPin() {
  return Boolean(ENV_APP_PIN || claimedPin);
}

function verifyPin(pin) {
  if (typeof pin !== 'string' || !pin) return false;
  if (ENV_APP_PIN) {
    const a = Buffer.from(pin);
    const b = Buffer.from(ENV_APP_PIN);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (claimedPin) {
    const derived = crypto.scryptSync(pin, claimedPin.salt, 64);
    return derived.length === claimedPin.hash.length && crypto.timingSafeEqual(derived, claimedPin.hash);
  }
  return false;
}

function claimPin(pin) {
  if (hasConfiguredPin()) return false;
  if (typeof pin !== 'string' || pin.length < 4 || pin.length > 12) return false;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pin, salt, 64);
  claimedPin = { salt, hash };
  return true;
}

function clientIp(req) {
  return req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(req, res) {
  const ip = String(clientIp(req));
  const nowMs = Date.now();
  const entry = loginAttempts.get(ip);
  if (entry && entry.resetAt > nowMs && entry.count >= MAX_LOGIN_ATTEMPTS) {
    res.status(429).json({ ok: false, error: 'Terlalu banyak percobaan. Coba lagi nanti.' });
    return false;
  }
  if (entry && entry.resetAt <= nowMs) {
    loginAttempts.delete(ip);
  }
  return true;
}

function recordFailedLogin(req) {
  const ip = String(clientIp(req));
  const nowMs = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt <= nowMs) {
    loginAttempts.set(ip, { count: 1, resetAt: nowMs + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginFailures(req) {
  loginAttempts.delete(String(clientIp(req)));
}

function sessionToken() {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update('tim-muse-session:' + sessionEpoch)
    .digest('hex');
}

function isAuthed(req) {
  const cookie = req.headers.cookie || '';
  const cookieMatch = cookie.match(/(?:^|;\s*)tm_session=([a-f0-9]+)/);
  const auth = req.headers.authorization || '';
  const bearerMatch = auth.match(/^Bearer\s+([a-f0-9]+)$/i);
  const token = (cookieMatch && cookieMatch[1]) || (bearerMatch && bearerMatch[1]) || '';
  if (!token) return false;
  const expected = sessionToken();
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireAuth(req, res) {
  if (!isAuthed(req)) {
    res.status(401).json({
      ok: false,
      error: 'Belum login.',
      needs_setup: !hasConfiguredPin(),
    });
    return false;
  }
  return true;
}

function verifyCsrf(req, res) {
  const origin = req.headers.origin;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (!expectedHost || originHost !== expectedHost) {
        res.status(403).json({ ok: false, error: 'Origin tidak diizinkan.' });
        return false;
      }
    } catch {
      res.status(403).json({ ok: false, error: 'Origin tidak valid.' });
      return false;
    }
  }
  const hasCookieAuth = /(?:^|;\s*)tm_session=/.test(req.headers.cookie || '');
  const hasCustomHeader = Boolean(req.headers['x-requested-with']);
  const hasBearer = /^Bearer\s+[a-f0-9]+$/i.test(req.headers.authorization || '');
  if (hasCookieAuth && !hasBearer && !origin && !hasCustomHeader) {
    res.status(403).json({ ok: false, error: 'Permintaan ditolak.' });
    return false;
  }
  return true;
}

function issueSessionCookie(req, res) {
  const token = sessionToken();
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const flags = isHttps
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=' + (30 * 24 * 3600)
    : 'HttpOnly; SameSite=Lax; Path=/; Max-Age=' + (30 * 24 * 3600);
  res.setHeader('Set-Cookie', 'tm_session=' + token + '; ' + flags);
  return token;
}

function clearSessionCookie(req, res) {
  sessionEpoch += 1;
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const flags = isHttps
    ? 'HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0'
    : 'HttpOnly; SameSite=Lax; Path=/; Max-Age=0';
  res.setHeader('Set-Cookie', 'tm_session=; ' + flags);
}

async function mockSupa(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();

  if (path.startsWith('/rest/v1/agents')) {
    if (method === 'GET') {
      return mockStore.agents.slice();
    }
    if (method === 'PATCH') {
      const idMatch = path.match(/agent_id=eq\.([^&]+)/);
      const id = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const agent = mockStore.agents.find((a) => a.agent_id === id);
      if (!agent) return [];
      const patch = JSON.parse(options.body || '{}');
      if (typeof patch.is_active === 'boolean') agent.is_active = patch.is_active;
      return [agent];
    }
  }

  if (path.startsWith('/rest/v1/messages')) {
    if (method === 'GET') {
      let list = mockStore.messages.slice();
      const ltMatch = path.match(/created_at=lt\.([^&]+)/);
      if (ltMatch) {
        const cutoff = new Date(decodeURIComponent(ltMatch[1])).getTime();
        list = list.filter((m) => new Date(m.created_at).getTime() < cutoff);
      }
      const limitMatch = path.match(/limit=(\d+)/);
      const limit = limitMatch ? Math.min(Number(limitMatch[1]), 120) : 120;
      return list.slice(-limit).reverse();
    }
    if (method === 'POST') {
      const payload = JSON.parse(options.body || '{}');
      const nextId = mockStore.messages.length ? mockStore.messages[mockStore.messages.length - 1].id + 1 : 1;
      const msg = {
        id: nextId,
        sender_id: payload.sender_id || 'owner',
        recipient_id: payload.recipient_id || 'semua',
        body: payload.body || '',
        status: payload.status || 'baru',
        created_at: new Date().toISOString(),
        read_by: Array.isArray(payload.read_by) ? payload.read_by : [],
        posted_to_discord: false,
      };
      mockStore.messages.push(msg);
      return [msg];
    }
  }

  if (path.startsWith('/rest/v1/tasks')) {
    if (method === 'GET') {
      const idMatch = path.match(/id=eq\.([^&]+)/);
      let list = mockStore.tasks.slice();
      if (idMatch) {
        const id = decodeURIComponent(idMatch[1]);
        list = list.filter((t) => t.id === id);
      }
      return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 100);
    }
    if (method === 'POST') {
      const payload = JSON.parse(options.body || '{}');
      const nowIso = new Date().toISOString();
      const task = {
        id: payload.id,
        scope: payload.scope || 'umum',
        title: payload.title || '',
        detail: payload.detail || null,
        created_by: payload.created_by || 'owner',
        recipient_id: payload.recipient_id || 'koordinator',
        status: payload.status || 'baru',
        result_url: null,
        reason: null,
        history: Array.isArray(payload.history) ? payload.history : [{ status: 'baru', at: nowIso }],
        created_at: payload.created_at || nowIso,
        updated_at: payload.updated_at || nowIso,
      };
      mockStore.tasks.unshift(task);
      return [task];
    }
    if (method === 'PATCH') {
      const idMatch = path.match(/id=eq\.([^&]+)/);
      const id = idMatch ? decodeURIComponent(idMatch[1]) : '';
      const statusMatch = path.match(/status=eq\.([^&]+)/);
      const reqStatus = statusMatch ? decodeURIComponent(statusMatch[1]) : '';
      const task = mockStore.tasks.find((t) => t.id === id && (!reqStatus || t.status === reqStatus));
      if (!task) return [];
      const patch = JSON.parse(options.body || '{}');
      if (patch.status) task.status = patch.status;
      if (Object.prototype.hasOwnProperty.call(patch, 'reason')) task.reason = patch.reason;
      task.updated_at = patch.updated_at || new Date().toISOString();
      if (Array.isArray(patch.history)) {
        task.history = patch.history;
      } else if (Array.isArray(task.history)) {
        task.history.push({ status: task.status, at: task.updated_at, ...(patch.reason ? { note: patch.reason } : {}) });
      }
      return [task];
    }
  }
  return [];
}

async function supa(path, options = {}) {
  if (!HAS_SUPABASE) {
    return mockSupa(path, options);
  }
  const res = await fetch(SUPABASE_URL + path, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: 'Bearer ' + SUPABASE_SERVICE_ROLE_KEY,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!res.ok) {
    const err = new Error('Supabase ' + res.status);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

module.exports = {
  VALID_AGENTS,
  RECIPIENTS,
  hubEvents,
  notifyHubChange,
  hasConfiguredPin,
  verifyPin,
  claimPin,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginFailures,
  sessionToken,
  issueSessionCookie,
  clearSessionCookie,
  requireAuth,
  verifyCsrf,
  supa,
  crypto,
};
