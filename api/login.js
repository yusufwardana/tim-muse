const { APP_PIN, sessionToken, crypto } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const pin = String((req.body && req.body.pin) || '');
  const a = Buffer.from(pin);
  const b = Buffer.from(APP_PIN || '');
  const ok = a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(401).json({ ok: false, error: 'PIN salah.' });
  res.setHeader('Set-Cookie',
    'tm_session=' + sessionToken() + '; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=' + (30 * 24 * 3600));
  return res.status(200).json({ ok: true });
};
