const { VALID_AGENTS, requireAuth, verifyCsrf, notifyHubChange, supa } = require('./_lib');

// Founder creates a new task assigned to an agent.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (!requireAuth(req, res)) return;

  const recipient = typeof req.body?.recipient_id === 'string' ? req.body.recipient_id.trim() : '';
  const scope = typeof req.body?.scope === 'string' ? req.body.scope.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const detail = typeof req.body?.detail === 'string' ? req.body.detail.trim() : '';

  if (!VALID_AGENTS.includes(recipient)) {
    return res.status(400).json({ ok: false, error: 'Agen penerima tidak valid.' });
  }
  if (!scope || scope.length > 40) {
    return res.status(400).json({ ok: false, error: 'Wilayah tugas wajib diisi (maks 40 karakter).' });
  }
  if (!title || title.length > 200) {
    return res.status(400).json({ ok: false, error: 'Judul tugas wajib diisi (maks 200 karakter).' });
  }
  if (detail.length > 2000) {
    return res.status(400).json({ ok: false, error: 'Detail tugas terlalu panjang.' });
  }

  try {
    const existing = await supa('/rest/v1/tasks?select=id&order=created_at.desc&limit=100');
    let maxNum = 0;
    if (Array.isArray(existing)) {
      existing.forEach((t) => {
        const m = String(t.id || '').match(/^TM-(\d+)$/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (n > maxNum) maxNum = n;
        }
      });
    }
    const nextId = 'TM-' + String(maxNum + 1).padStart(3, '0');
    const nowIso = new Date().toISOString();

    const rows = await supa('/rest/v1/tasks', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        id: nextId,
        scope,
        title,
        detail: detail || null,
        created_by: 'owner',
        recipient_id: recipient,
        status: 'baru',
        history: [{ status: 'baru', at: nowIso }],
        created_at: nowIso,
        updated_at: nowIso,
      }),
    });
    notifyHubChange();
    return res.status(201).json({ ok: true, task: Array.isArray(rows) ? rows[0] : rows });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Tugas gagal dibuat.' });
  }
};
