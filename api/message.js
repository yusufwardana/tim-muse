const { requireAuth, supa } = require('./_lib');

const RECIPIENTS = ['semua', 'koordinator', 'pengembang', 'riset', 'konten'];

// Founder sends a message to one agent or to everyone (semua).
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!requireAuth(req, res)) return;
  const recipient = String((req.body && req.body.recipient_id) || 'semua');
  const body = String((req.body && req.body.body) || '').trim();
  if (!RECIPIENTS.includes(recipient)) return res.status(400).json({ ok: false, error: 'Penerima tidak dikenal.' });
  if (!body) return res.status(400).json({ ok: false, error: 'Pesan kosong.' });
  if (body.length > 4000) return res.status(400).json({ ok: false, error: 'Pesan terlalu panjang.' });
  try {
    await supa('/rest/v1/messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ sender_id: 'owner', recipient_id: recipient, body, status: 'baru', read_by: [] }),
    });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Pesan gagal terkirim.' });
  }
};
