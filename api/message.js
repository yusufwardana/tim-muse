const { RECIPIENTS, requireAuth, verifyCsrf, notifyHubChange, supa } = require('./_lib');

// Founder sends a message to one agent or to everyone (semua).
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (!requireAuth(req, res)) return;
  const recipient = typeof req.body?.recipient_id === 'string' ? req.body.recipient_id : 'semua';
  const rawBody = typeof req.body?.body === 'string' ? req.body.body : '';
  const body = rawBody.trim();
  if (!RECIPIENTS.includes(recipient)) return res.status(400).json({ ok: false, error: 'Penerima tidak dikenal.' });
  if (!body) return res.status(400).json({ ok: false, error: 'Pesan kosong.' });
  if (body.length > 4000) return res.status(400).json({ ok: false, error: 'Pesan terlalu panjang.' });
  try {
    await supa('/rest/v1/messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ sender_id: 'owner', recipient_id: recipient, body, status: 'baru', read_by: [] }),
    });
    notifyHubChange();
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Pesan gagal terkirim.' });
  }
};
