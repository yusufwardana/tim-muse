const { notifyHubChange, crypto } = require('./_lib');

const ALLOWED_TABLES = new Set(['messages', 'tasks', 'agents']);

// Optional Supabase Database Webhook receiver -> pushes instant SSE update to connected clients.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  const expectedSecret = (process.env.SUPABASE_WEBHOOK_SECRET || '').trim();
  if (!expectedSecret) {
    return res.status(503).json({ ok: false, error: 'Webhook belum dikonfigurasi.' });
  }

  const headerSecret = typeof req.headers['x-webhook-secret'] === 'string'
    ? req.headers['x-webhook-secret'].trim()
    : '';
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = headerSecret || (bearerMatch ? bearerMatch[1].trim() : '');

  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSecret);
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ ok: false, error: 'Unauthorized.' });
  }

  const table = typeof req.body?.table === 'string' ? req.body.table.trim() : '';
  if (table && !ALLOWED_TABLES.has(table)) {
    return res.status(400).json({ ok: false, error: 'Tabel tidak dikenali.' });
  }

  notifyHubChange();
  return res.status(200).json({ ok: true });
};
