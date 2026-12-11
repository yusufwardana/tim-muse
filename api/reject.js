const { requireAuth, verifyCsrf, notifyHubChange, supa } = require('./_lib');

// Founder requests revision or rejects a task waiting for approval.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (!requireAuth(req, res)) return;

  const id = typeof req.body?.task_id === 'string' ? req.body.task_id.trim() : '';
  const action = typeof req.body?.action === 'string' ? req.body.action.trim() : 'revisi';
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

  if (!/^[A-Z]{2}-\d{3}$/.test(id)) {
    return res.status(400).json({ ok: false, error: 'ID tugas tidak valid.' });
  }
  if (!['revisi', 'tolak'].includes(action)) {
    return res.status(400).json({ ok: false, error: 'Aksi tidak dikenal.' });
  }
  if (!reason || reason.length > 500) {
    return res.status(400).json({ ok: false, error: 'Alasan wajib diisi (maks 500 karakter).' });
  }

  const nextStatus = action === 'tolak' ? 'ditolak' : 'dikerjakan';
  const nowIso = new Date().toISOString();

  try {
    const found = await supa('/rest/v1/tasks?select=id,status,history&id=eq.' + encodeURIComponent(id));
    const current = Array.isArray(found) ? found[0] : null;
    if (!current || current.status !== 'menunggu_persetujuan') {
      return res.status(409).json({ ok: false, error: 'Tugas tidak sedang menunggu persetujuan.' });
    }
    const history = Array.isArray(current.history) ? current.history.slice() : [];
    history.push({ status: nextStatus, at: nowIso, note: reason });

    const rows = await supa(
      '/rest/v1/tasks?id=eq.' + encodeURIComponent(id) + '&status=eq.menunggu_persetujuan',
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          status: nextStatus,
          reason,
          history,
          updated_at: nowIso,
        }),
      }
    );
    if (!rows || rows.length === 0) {
      return res.status(409).json({ ok: false, error: 'Tugas tidak sedang menunggu persetujuan.' });
    }
    notifyHubChange();
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Perubahan status tugas gagal disimpan.' });
  }
};
