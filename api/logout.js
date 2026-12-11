const { verifyCsrf, clearSessionCookie } = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  if (!verifyCsrf(req, res)) return;
  clearSessionCookie(req, res);
  return res.status(200).json({ ok: true });
};
