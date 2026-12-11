const express = require('express');
const path = require('path');

const loginHandler = require('./api/login');
const setupPinHandler = require('./api/setup-pin');
const logoutHandler = require('./api/logout');
const dataHandler = require('./api/data');
const streamHandler = require('./api/stream');
const messageHandler = require('./api/message');
const tasksHandler = require('./api/tasks');
const approveHandler = require('./api/approve');
const rejectHandler = require('./api/reject');
const agentsHandler = require('./api/agents');
const webhookSupabaseHandler = require('./api/webhook-supabase');
const { startSupabaseRealtime } = require('./api/_realtime');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '16kb' }));

app.all('/api/login', loginHandler);
app.all('/api/setup-pin', setupPinHandler);
app.all('/api/logout', logoutHandler);
app.all('/api/data', dataHandler);
app.all('/api/stream', streamHandler);
app.all('/api/message', messageHandler);
app.all('/api/tasks', tasksHandler);
app.all('/api/approve', approveHandler);
app.all('/api/reject', rejectHandler);
app.all('/api/agents', agentsHandler);
app.post('/api/webhook/supabase', webhookSupabaseHandler);

const PUBLIC_FILES = ['/', '/index.html', '/style.css', '/app.js', '/avatars.js'];
app.get(PUBLIC_FILES, (req, res) => {
  const rel = req.path === '/' ? 'index.html' : req.path.slice(1);
  res.sendFile(path.join(__dirname, rel));
});

app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, error: 'Format permintaan tidak valid.' });
  }
  return res.status(500).json({ ok: false, error: 'Terjadi kesalahan server.' });
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Tim Muse listening on http://0.0.0.0:${PORT}`);
  startSupabaseRealtime();
});
