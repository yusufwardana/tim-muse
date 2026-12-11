const { requireAuth, supa } = require('./_lib');

// Read-only snapshot of the hub: agents, recent messages, tasks.
// Supports optional ?before=<ISO timestamp> to load older message pages.
// webhook_url and token_hash are never selected.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!requireAuth(req, res)) return;

  const beforeRaw = typeof req.query?.before === 'string' ? req.query.before.trim() : '';
  let beforeIso = '';
  if (beforeRaw) {
    const parsed = new Date(beforeRaw);
    if (Number.isNaN(parsed.getTime())) {
      return res.status(400).json({ ok: false, error: 'Parameter waktu tidak valid.' });
    }
    beforeIso = parsed.toISOString();
  }

  try {
    if (beforeIso) {
      const limit = 60;
      const older = await supa(
        '/rest/v1/messages?select=id,sender_id,recipient_id,body,status,created_at,read_by,posted_to_discord&created_at=lt.' +
          encodeURIComponent(beforeIso) +
          '&order=created_at.desc&limit=' + limit
      );
      older.reverse();
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({ ok: true, messages: older, has_more: older.length === limit });
    }

    const limit = 120;
    const [agents, messages, tasks] = await Promise.all([
      supa('/rest/v1/agents?select=agent_id,display_name,color,role,agent_type,scopes,poll_interval_minutes,is_active&order=created_at'),
      supa('/rest/v1/messages?select=id,sender_id,recipient_id,body,status,created_at,read_by,posted_to_discord&order=created_at.desc&limit=' + limit),
      supa('/rest/v1/tasks?select=id,scope,title,detail,created_by,recipient_id,status,result_url,reason,history,created_at,updated_at&order=created_at.desc&limit=100'),
    ]);
    messages.reverse();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, agents, messages, tasks, has_more: messages.length === limit });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Gagal mengambil data hub.' });
  }
};
