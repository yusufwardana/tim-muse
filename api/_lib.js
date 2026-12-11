// Shared helpers for Tim Muse web API functions.
// Secrets live ONLY in Vercel environment variables:
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_PIN, SESSION_SECRET
const crypto = require('crypto');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const APP_PIN = process.env.APP_PIN;
const SESSION_SECRET = process.env.SESSION_SECRET;

function sessionToken() {
  return crypto.createHmac('sha256', SESSION_SECRET).update('tim-muse-session').digest('hex');
}

function isAuthed(req) {
  const cookie = req.headers.cookie || '';
  const match = cookie.match(/(?:^|;\s*)tm_session=([a-f0-9]+)/);
  if (!match) return false;
  const expected = sessionToken();
  const a = Buffer.from(match[1]);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function requireAuth(req, res) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !APP_PIN || !SESSION_SECRET) {
    res.status(500).json({ ok: false, error: 'Server belum dikonfigurasi.' });
    return false;
  }
  if (!isAuthed(req)) {
    res.status(401).json({ ok: false, error: 'Belum login.' });
    return false;
  }
  return true;
}

async function supa(path, options = {}) {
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

module.exports = { APP_PIN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, sessionToken, requireAuth, supa, crypto };
