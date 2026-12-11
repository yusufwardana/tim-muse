const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const { notifyHubChange } = require('./_lib');

const STATUS_FILE = '/tmp/tim-muse-realtime-status.json';

let realtimeClient = null;
let realtimeChannel = null;
let debounceTimer = null;
let reconnectTimer = null;

const state = {
  hasSupabase: false,
  status: 'INIT',
  error: null,
  tables: ['messages', 'tasks', 'agents'],
  events: ['INSERT', 'UPDATE', 'DELETE'],
  eventsReceived: 0,
  lastEventTable: null,
  lastEventType: null,
  lastEventAt: null,
  subscribedAt: null,
  updatedAt: new Date().toISOString(),
};

function writeStatus() {
  state.updatedAt = new Date().toISOString();
  try {
    fs.writeFileSync(STATUS_FILE, JSON.stringify(state, null, 2));
  } catch (_) {}
}

function handleRowChange(table, payload) {
  state.eventsReceived += 1;
  state.lastEventTable = table;
  state.lastEventType = (payload && payload.eventType) || null;
  state.lastEventAt = new Date().toISOString();
  writeStatus();

  if (debounceTimer) return;
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    notifyHubChange();
  }, 150);
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (realtimeClient && realtimeChannel) {
      try { realtimeClient.removeChannel(realtimeChannel); } catch (_) {}
      realtimeChannel = null;
    }
    subscribeChannel();
  }, 5000);
}

function subscribeChannel() {
  if (!realtimeClient || realtimeChannel) return;
  state.status = 'SUBSCRIBING';
  state.error = null;
  writeStatus();

  realtimeChannel = realtimeClient
    .channel('tim-muse-hub-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (p) => handleRowChange('messages', p))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, (p) => handleRowChange('tasks', p))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'agents' }, (p) => handleRowChange('agents', p))
    .subscribe((status, err) => {
      state.status = status;
      state.error = err ? (err.message || String(err)) : null;
      if (status === 'SUBSCRIBED') {
        state.subscribedAt = new Date().toISOString();
        console.log('[Tim Muse] Supabase Realtime connected (messages, tasks, agents).');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        console.warn('[Tim Muse] Supabase Realtime status:', status, state.error || '');
        scheduleReconnect();
      }
      writeStatus();
    });
}

function startSupabaseRealtime() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  state.hasSupabase = Boolean(url && anonKey);

  if (!state.hasSupabase) {
    state.status = 'NOT_CONFIGURED';
    state.error = 'SUPABASE_URL or SUPABASE_ANON_KEY missing';
    writeStatus();
    return;
  }

  if (realtimeChannel) return;

  try {
    realtimeClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 5 } },
    });
    subscribeChannel();
  } catch (e) {
    state.status = 'ERROR';
    state.error = e.message;
    writeStatus();
    console.warn('[Tim Muse] Failed to initialize Supabase Realtime:', e.message);
  }
}

module.exports = { startSupabaseRealtime };
