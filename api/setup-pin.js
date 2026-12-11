const { hasConfiguredPin, claimPin, issueSessionCookie, verifyCsrf } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (hasConfiguredPin()) {
    return res.status(409).json({ ok: false, error: 'PIN sudah dikonfigurasi.' });
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
  if (pin.length < 4 || pin.length > 12) {
    return res.status(400).json({ ok: false, error: 'PIN harus 4 sampai 12 karakter.' });
  }
  if (!claimPin(pin)) {
    return res.status(409).json({ ok: false, error: 'PIN sudah dikonfigurasi.' });
  }
  const token = issueSessionCookie(req, res);
  return res.status(200).json({ ok: true, token });
};
