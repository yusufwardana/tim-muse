const {
  hasConfiguredPin,
  verifyPin,
  checkLoginRateLimit,
  recordFailedLogin,
  clearLoginFailures,
  issueSessionCookie,
  verifyCsrf,
} = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  if (!checkLoginRateLimit(req, res)) return;
  if (!hasConfiguredPin()) {
    return res.status(409).json({ ok: false, needs_setup: true, error: 'PIN belum diatur.' });
  }
  const pin = typeof req.body?.pin === 'string' ? req.body.pin : '';
  if (!verifyPin(pin)) {
    recordFailedLogin(req);
    return res.status(401).json({ ok: false, error: 'PIN salah.' });
  }
  clearLoginFailures(req);
  const token = issueSessionCookie(req, res);
  return res.status(200).json({ ok: true, token });
};
