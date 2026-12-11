const { hubEvents, requireAuth } = require('./_lib');

// Server-Sent Events stream notifying the client when hub data changes.
module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ ok: false });
  if (!requireAuth(req, res)) return;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 5000\n\n');

  const onUpdate = (payload) => {
    res.write('event: update\ndata: ' + JSON.stringify(payload) + '\n\n');
  };
  hubEvents.on('update', onUpdate);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    hubEvents.off('update', onUpdate);
  });
};
