// Streaming chat: Supabase Realtime (server-side, service_role) -> SSE.
// The browser only receives change notifications; it refetches /api/data.
// Vercel functions are time-boxed, so the stream closes after ~55s and
// EventSource reconnects automatically.
const { requireAuth, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = require('./_lib');

module.exports = async (req, res) => {
  if (!requireAuth(req, res)) return;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (event, data) => {
    try { res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); } catch {}
  };
  send('ready', { ok: true });

  const wsUrl = SUPABASE_URL.replace(/^http/, 'ws') +
    '/realtime/v1/websocket?apikey=' + encodeURIComponent(SUPABASE_SERVICE_ROLE_KEY) + '&vsn=1.0.0';
  let ws;
  try {
    ws = new WebSocket(wsUrl);
  } catch (e) {
    send('error', { error: 'realtime-unavailable' });
    res.end();
    return;
  }

  let ref = 0;
  const heartbeat = setInterval(() => {
    try { ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++ref) })); } catch {}
    try { res.write(': ping\n\n'); } catch {}
  }, 15000);

  const deadline = setTimeout(() => cleanup(true), 55000);
  let done = false;
  function cleanup(endRes) {
    if (done) return;
    done = true;
    clearInterval(heartbeat);
    clearTimeout(deadline);
    try { ws.close(); } catch {}
    if (endRes) { try { res.end(); } catch {} }
  }

  ws.onopen = () => {
    ws.send(JSON.stringify({
      topic: 'realtime:tim-muse',
      event: 'phx_join',
      payload: {
        config: {
          broadcast: { ack: false, self: false },
          presence: { key: '' },
          postgres_changes: [
            { event: '*', schema: 'public', table: 'messages' },
            { event: '*', schema: 'public', table: 'tasks' },
            { event: '*', schema: 'public', table: 'agents' },
          ],
        },
        access_token: SUPABASE_SERVICE_ROLE_KEY,
      },
      ref: String(++ref),
    }));
  };
  ws.onmessage = (msg) => {
    let parsed;
    try { parsed = JSON.parse(msg.data); } catch { return; }
    if (parsed.event === 'postgres_changes') {
      const p = parsed.payload || {};
      send('change', { table: p.data && p.data.table, type: p.data && p.data.type });
    } else if (parsed.event === 'phx_reply' && parsed.payload && parsed.payload.status === 'ok') {
      send('subscribed', { ok: true });
    }
  };
  ws.onerror = (e) => { console.error('[stream] realtime ws error:', (e && e.message) || 'unknown'); send('error', { error: 'realtime-error' }); cleanup(true); };
  ws.onclose = () => cleanup(true);
  req.on('close', () => cleanup(false));
};

module.exports.config = { maxDuration: 60 };
