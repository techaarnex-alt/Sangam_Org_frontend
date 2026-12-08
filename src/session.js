import axios from 'axios';

export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1').replace(/\/$/, '');
const options = { baseURL: API_BASE_URL, allowAbsoluteUrls: false, withCredentials: true, timeout: 25000, headers: { Accept: 'application/json' } };
const cookieClient = axios.create({ ...options, headers: { ...options.headers, 'X-Sangam-Session': '1' } });
export const transport = axios.create(options);

const terminal = new Set(['INVALID_ACCESS_TOKEN', 'REFRESH_TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'SESSION_REVOKED', 'SESSION_INACTIVE']);
const listeners = new Set();
const waiters = new Set();
const logoutMarker = 'sangam-logout-pending';
const signalKey = 'sangam-session-signal';
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('sangam-auth') : null;
let access = '';
let session = null;
let state = { status: 'restoring' };
let refreshFlight;
let idleTimer;
let generation = 0;

const identity = (user) => user && JSON.stringify([user.id, user.laboratory?._id || user.laboratory?.id, user.role]);
const errorCode = (error) => error.response?.data?.error?.code;
const publish = (next) => {
  state = next;
  listeners.forEach((listener) => listener(state));
};
export const subscribeSession = (listener) => {
  listeners.add(listener);
  listener(state);
  return () => listeners.delete(listener);
};
export const getAccessToken = () => access;
export const requireSignIn = () => lock('SESSION_REVOKED');

function broadcast(message) {
  if (channel) channel.postMessage(message);
  else {
    try { localStorage.setItem(signalKey, JSON.stringify({ ...message, timestamp: Date.now() })); } catch { /* Storage unavailable. */ }
  }
}

function logoutPending() {
  try { return localStorage.getItem(logoutMarker) === '1'; } catch { return false; }
}
function rememberLogout(pending) {
  try {
    if (pending) localStorage.setItem(logoutMarker, '1');
    else localStorage.removeItem(logoutMarker);
  } catch { /* Storage unavailable. */ }
}

function exclusive(task) {
  return globalThis.navigator?.locks
    ? navigator.locks.request('sangam-refresh:' + API_BASE_URL, task)
    : task();
}

const abandoned = () => Object.assign(new Error('The operation was cancelled because the session changed.'), { code: 'SESSION_CANCELLED' });

function discard() {
  generation++;
  access = '';
  session = null;
  clearTimeout(idleTimer);
  for (const waiter of waiters) waiter.reject(abandoned());
  waiters.clear();
  publish({ status: 'signed-out' });
}

function lock(reason, notify = true) {
  access = '';
  clearTimeout(idleTimer);
  if (!session) {
    publish({ status: reason === 'network' ? 'restore-failed' : 'signed-out' });
    return;
  }
  publish({ status: 'locked', reason });
  if (notify && reason !== 'network') broadcast({ type: 'locked', sessionId: session.sessionId, reason });
}

function deadline() {
  clearTimeout(idleTimer);
  if (!session) return;
  const absolute = Date.parse(session.expiresAt);
  const idle = Date.parse(session.idleUntil);
  idleTimer = setTimeout(() => lock(absolute <= idle ? 'REFRESH_TOKEN_EXPIRED' : 'SESSION_INACTIVE'), Math.max(0, Math.min(absolute, idle) - Date.now()));
}

function accept(result) {
  if (!result?.token || !result?.user || !result?.sessionId) throw new Error('Incomplete session response.');
  if (session && identity(session.user) !== identity(result.user)) discard();
  if (session?.sessionId !== result.sessionId) lastActivity = 0;
  access = result.token;
  const { token, ...metadata } = result;
  session = metadata;
  deadline();
  publish({ status: 'active', user: result.user });
  for (const waiter of waiters) waiter.resolve();
  waiters.clear();
  return result;
}

export function restoreSession() {
  if (refreshFlight) return refreshFlight;
  const epoch = generation;
  refreshFlight = exclusive(async () => {
    if (epoch !== generation) throw abandoned();
    if (logoutPending()) {
      await cookieClient.post('/auth/logout');
      rememberLogout(false);
      discard();
      return;
    }
    const response = await cookieClient.post('/auth/refresh');
    if (epoch !== generation) throw abandoned();
    return accept(response.data.data);
  }).catch((error) => {
    if (epoch === generation) lock(terminal.has(errorCode(error)) ? errorCode(error) : 'network');
    throw error;
  }).finally(() => { refreshFlight = null; });
  return refreshFlight;
}

export async function loginSession(identifier, password) {
  const epoch = generation;
  return exclusive(async () => {
    if (epoch !== generation) throw abandoned();
    const response = await cookieClient.post('/auth/login', {
      ...(identifier.includes('@') ? { email: identifier } : { username: identifier }), password,
    }).catch((error) => {
      throw new Error(error.response?.data?.message || 'Could not sign in. Check the connection and try again.');
    });
    if (epoch !== generation) throw abandoned();
    rememberLogout(false);
    const result = accept(response.data.data);
    broadcast({ type: 'signed-in', sessionId: result.sessionId });
    return result;
  });
}

export function logoutSession() {
  const token = access;
  rememberLogout(true);
  discard();
  broadcast({ type: 'signed-out' });
  return exclusive(async () => {
    await cookieClient.post('/auth/logout', undefined, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    rememberLogout(false);
  });
}

function awaitReauthentication() {
  if (!session) return Promise.reject(abandoned());
  if (state.status === 'active') return Promise.resolve();
  return new Promise((resolve, reject) => waiters.add({ resolve, reject }));
}

transport.interceptors.request.use(async (config) => {
  if (config.sessionPublic) return config;
  const epoch = config.sessionGeneration ?? generation;
  if (state.status === 'locked') await awaitReauthentication();
  if (epoch !== generation) throw abandoned();
  config.sessionGeneration = epoch;
  config.sentAccess = access;
  if (access) config.headers.set('Authorization', 'Bearer ' + access);
  else config.headers.delete('Authorization');
  return config;
});

transport.interceptors.response.use((response) => {
  if (!response.config.sessionPublic && response.config.sessionGeneration !== generation) throw abandoned();
  return response;
}, async (error) => {
  const config = error.config;
  const code = errorCode(error);
  if (!config || config.sessionPublic || error.response?.status !== 401 ||
      config.sessionGeneration !== generation || !session) throw error;
  if (config.authReplay) {
    if (terminal.has(code)) lock(code);
    throw error;
  }

  if (state.status === 'locked' && (terminal.has(code) || code === 'ACCESS_TOKEN_EXPIRED')) {
    await awaitReauthentication();
  } else if (code === 'ACCESS_TOKEN_EXPIRED') {
    if (!access || access === config.sentAccess) {
      try { await restoreSession(); } catch { await awaitReauthentication(); }
    }
  } else if (terminal.has(code)) {
    if (config.sentAccess !== access && access) throw error;
    lock(code);
    await awaitReauthentication();
  } else {
    throw error;
  }

  if (generation !== config.sessionGeneration) throw abandoned();
  config.authReplay = true;
  return transport(config);
});

let lastActivity = 0;
let activityPending = false;
export async function recordSessionActivity(event) {
  if (!event.isTrusted || state.status !== 'active' || !session || activityPending ||
      Date.now() - lastActivity < 60_000 || document.visibilityState !== 'visible') return;
  lastActivity = Date.now();
  activityPending = true;
  const id = session.sessionId;
  try {
    const { data } = await transport.post('/auth/activity', undefined, { headers: { 'X-Sangam-Session': '1' } });
    if (session?.sessionId !== id || state.status !== 'active') return;
    session.idleUntil = data.data.idleUntil;
    deadline();
    broadcast({ type: 'activity', sessionId: id, idleUntil: session.idleUntil });
  } catch { /* The server remains authoritative if activity cannot be delivered. */ }
  finally { activityPending = false; }
}

function receive(message) {
  if (message.type === 'signed-out') discard();
  else if (message.type === 'signed-in' && message.sessionId !== session?.sessionId) {
    if (session) lock('account-changed', false);
    restoreSession().catch(() => {});
  } else if (message.sessionId === session?.sessionId && session) {
    if (message.type === 'locked') lock(message.reason, false);
    if (message.type === 'activity' && state.status === 'active' && Date.parse(message.idleUntil) > Date.parse(session.idleUntil)) {
      session.idleUntil = message.idleUntil;
      deadline();
    }
  }
}
if (channel) channel.addEventListener('message', (event) => receive(event.data));
if (typeof window !== 'undefined') window.addEventListener('storage', (event) => {
  if (!channel && event.key === signalKey && event.newValue) {
    try { receive(JSON.parse(event.newValue)); } catch { /* Ignore malformed messages. */ }
  }
});
if (typeof window !== 'undefined') window.addEventListener('pageshow', (event) => {
  if (!event.persisted || !session) return;
  lock('network', false);
  restoreSession().catch(() => {});
});
