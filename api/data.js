const { requireAuth, supa } = require('./_lib');

// Read-only snapshot of the hub: agents, recent messages, tasks.
// webhook_url and token_hash are never selected.
module.exports = async (req, res) => {
  if (!requireAuth(req, res)) return;
  try {
    const [agents, messages, tasks] = await Promise.all([
      supa('/rest/v1/agents?select=agent_id,display_name,color,role,agent_type,scopes,poll_interval_minutes,is_active&order=created_at'),
      supa('/rest/v1/messages?select=id,sender_id,recipient_id,body,status,created_at,read_by,posted_to_discord&order=created_at.desc&limit=120'),
      supa('/rest/v1/tasks?select=id,scope,title,detail,created_by,recipient_id,status,result_url,reason,history,created_at,updated_at&order=created_at.desc&limit=100'),
    ]);
    messages.reverse();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, agents, messages, tasks });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Gagal mengambil data hub.' });
  }
};
