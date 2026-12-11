const fs = require('fs');
const { createClient } = require('@supabase/supabase-js');
const { notifyHubChange, supa } = require('./_lib');

const STATUS_FILE = '/tmp/tim-muse-realtime-status.json';

let realtimeClient = null;
let realtimeChannel = null;
let debounceTimer = null;
let reconnectTimer = null;
let verificationRan = false;

const state = {
  hasSupabase: false,
  authMode: 'service_role',
  status: 'INIT',
  error: null,
  tables: ['messages', 'tasks', 'agents'],
  events: ['INSERT', 'UPDATE', 'DELETE'],
  eventsReceived: 0,
  lastEventTable: null,
  lastEventType: null,
  lastEventAt: null,
  subscribedAt: null,
  verification: null,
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

async function runStartupVerification() {
  if (verificationRan) return;
  verificationRan = true;
  const result = {
    readOk: false,
    agentsCount: 0,
    messagesSampleCount: 0,
    tasksSampleCount: 0,
    safeWriteOk: false,
    safeWriteTarget: null,
    realtimeUpdateDelivered: false,
    error: null,
    checkedAt: new Date().toISOString(),
  };

  try {
    const [agents, messages, tasks] = await Promise.all([
      supa('/rest/v1/agents?select=agent_id,is_active&order=created_at'),
      supa('/rest/v1/messages?select=id&order=created_at.desc&limit=5'),
      supa('/rest/v1/tasks?select=id,status&order=created_at.desc&limit=5'),
    ]);
    result.readOk = Array.isArray(agents) && Array.isArray(messages) && Array.isArray(tasks);
    result.agentsCount = Array.isArray(agents) ? agents.length : 0;
    result.messagesSampleCount = Array.isArray(messages) ? messages.length : 0;
    result.tasksSampleCount = Array.isArray(tasks) ? tasks.length : 0;

    if (Array.isArray(agents) && agents.length > 0) {
      const target = agents[0];
      const beforeEvents = state.eventsReceived;
      const patched = await supa('/rest/v1/agents?agent_id=eq.' + encodeURIComponent(target.agent_id), {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ is_active: target.is_active }),
      });
      result.safeWriteOk = Array.isArray(patched) && patched.length > 0;
      result.safeWriteTarget = target.agent_id;

      await new Promise((r) => setTimeout(r, 1500));
      result.realtimeUpdateDelivered = state.eventsReceived > beforeEvents;
    }
  } catch (e) {
    result.error = e.message || String(e);
  }

  state.verification = result;
  writeStatus();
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
        console.log('[Tim Muse] Supabase Realtime connected with service_role (messages, tasks, agents).');
        runStartupVerification();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        console.warn('[Tim Muse] Supabase Realtime status:', status, state.error || '');
        scheduleReconnect();
      }
      writeStatus();
    });
}

function startSupabaseRealtime() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  state.hasSupabase = Boolean(url && serviceRoleKey);

  if (!state.hasSupabase) {
    state.status = 'NOT_CONFIGURED';
    state.error = 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing';
    writeStatus();
    return;
  }

  if (realtimeChannel) return;

  try {
    realtimeClient = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 5 } },
    });
    realtimeClient.realtime.setAuth(serviceRoleKey);
    subscribeChannel();
  } catch (e) {
    state.status = 'ERROR';
    state.error = e.message;
    writeStatus();
    console.warn('[Tim Muse] Failed to initialize Supabase Realtime:', e.message);
  }
}

module.exports = { startSupabaseRealtime };
