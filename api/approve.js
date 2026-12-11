const { requireAuth, supa } = require('./_lib');

// Founder approves a task that is waiting for approval -> selesai.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!requireAuth(req, res)) return;
  const id = String((req.body && req.body.task_id) || '');
  if (!/^[A-Z]{2}-\d{3}$/.test(id)) return res.status(400).json({ ok: false, error: 'ID tugas tidak valid.' });
  try {
    const rows = await supa(
      '/rest/v1/tasks?id=eq.' + encodeURIComponent(id) + '&status=eq.menunggu_persetujuan',
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ status: 'selesai', updated_at: new Date().toISOString() }),
      }
    );
    if (!rows || rows.length === 0) {
      return res.status(409).json({ ok: false, error: 'Tugas tidak sedang menunggu persetujuan.' });
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Persetujuan gagal disimpan.' });
  }
};
