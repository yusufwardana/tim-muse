const { VALID_AGENTS, requireAuth, verifyCsrf, notifyHubChange, supa } = require('./_lib');

// Founder toggles whether an agent is active or paused.
module.exports = async (req, res) => {
  if (req.method !== 'PATCH') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (!requireAuth(req, res)) return;

  const agentId = typeof req.body?.agent_id === 'string' ? req.body.agent_id.trim() : '';
  const isActive = req.body?.is_active;

  if (!VALID_AGENTS.includes(agentId)) {
    return res.status(400).json({ ok: false, error: 'Agen tidak valid.' });
  }
  if (typeof isActive !== 'boolean') {
    return res.status(400).json({ ok: false, error: 'Status aktif tidak valid.' });
  }

  try {
    const rows = await supa('/rest/v1/agents?agent_id=eq.' + encodeURIComponent(agentId), {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ is_active: isActive }),
    });
    if (!rows || rows.length === 0) {
      return res.status(404).json({ ok: false, error: 'Agen tidak ditemukan.' });
    }
    notifyHubChange();
    return res.status(200).json({ ok: true, agent: rows[0] });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Status agen gagal diperbarui.' });
  }
};
