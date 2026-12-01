// Offline-first storage.
// Every change is written to this phone first (localStorage), then pushed to the server.
// Each record carries the time it was last edited; when two devices disagree, the newest edit wins.
import { api } from './api.js';

const KINDS = ['program', 'settings', 'workout', 'bodyweight'];
const mem = {};
let userId = null;
let prefix = '';
let since = 0;
let rev = 0;
const subs = new Set();

export const status = { syncing: false, error: '', offline: false, lastSyncAt: 0, pulled: false, storageFull: false };
let onAuthLost = () => {};
export function setAuthLostHandler(fn) { onAuthLost = fn; }

function emit() { rev++; subs.forEach((fn) => { try { fn(rev); } catch (e) { console.error(e); } }); }
export const getRev = () => rev;
export function subscribe(fn) { subs.add(fn); return () => subs.delete(fn); }

const ls = () => globalThis.localStorage;
const keyOf = (kind, id) => prefix + 'r.' + kind + '.' + id;
function persist(kind, id, entry) {
  try {
    if (entry) ls().setItem(keyOf(kind, id), JSON.stringify(entry)); else ls().removeItem(keyOf(kind, id));
    status.storageFull = false;
  } catch (e) { status.storageFull = true; console.error('Could not save to this device:', e); }
}

export function open(id) {
  userId = id;
  prefix = 'kilo.' + id + '.';
  for (const k of KINDS) mem[k] = new Map();
  const store = ls();
  for (let i = 0; i < store.length; i++) {
    const name = store.key(i);
    if (!name || !name.startsWith(prefix + 'r.')) continue;
    const rest = name.slice(prefix.length + 2);
    const dot = rest.indexOf('.');
    const kind = rest.slice(0, dot), rid = rest.slice(dot + 1);
    if (!mem[kind]) continue;
    try { mem[kind].set(rid, JSON.parse(store.getItem(name))); } catch (e) { /* skip unreadable entry */ }
  }
  since = Number(store.getItem(prefix + 'since')) || 0;
  status.pulled = store.getItem(prefix + 'pulled') === '1';
  status.error = ''; status.offline = false; status.lastSyncAt = 0;
  emit();
}
export function close() {
  userId = null; prefix = '';
  for (const k of KINDS) mem[k] = new Map();
  clearTimeout(timer);
  emit();
}
export const isOpen = () => !!userId;

export function get(kind, id) {
  const e = mem[kind] && mem[kind].get(id);
  return e && !e.x ? e.d : null;
}
export function all(kind) {
  const out = [];
  if (mem[kind]) for (const e of mem[kind].values()) if (!e.x && e.d) out.push(e.d);
  return out;
}
export function put(kind, id, data) {
  const prev = mem[kind].get(id);
  const entry = { d: data, u: Math.max(Date.now(), prev ? prev.u + 1 : 0), x: 0, p: 1 };
  mem[kind].set(id, entry);
  persist(kind, id, entry);
  emit();
  scheduleSync();
}
export function del(kind, id) {
  const prev = mem[kind].get(id);
  if (!prev) return;
  const entry = { d: null, u: Math.max(Date.now(), prev.u + 1), x: 1, p: 1 };
  mem[kind].set(id, entry);
  persist(kind, id, entry);
  emit();
  scheduleSync();
}
export function pendingCount() {
  let n = 0;
  for (const k of KINDS) if (mem[k]) for (const e of mem[k].values()) if (e.p) n++;
  return n;
}

// Everything this account holds, for a backup file.
export function exportAll() {
  const out = [];
  for (const k of KINDS) if (mem[k]) for (const [id, e] of mem[k]) if (!e.x && e.d) out.push({ kind: k, id, data: e.d });
  return out;
}
// Put records from a backup file into this account. Same kind and id replaces what is there.
export function importAll(list) {
  let n = 0;
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || !KINDS.includes(r.kind) || !/^[A-Za-z0-9_-]{1,64}$/.test(String(r.id)) || !r.data || typeof r.data !== 'object') continue;
    const prev = mem[r.kind].get(String(r.id));
    const entry = { d: r.data, u: Math.max(Date.now(), prev ? prev.u + 1 : 0), x: 0, p: 1 };
    mem[r.kind].set(String(r.id), entry);
    persist(r.kind, String(r.id), entry);
    n++;
  }
  emit();
  scheduleSync(300);
  return n;
}

// Called when the app goes to the background: one last push that survives the page closing.
export function flushOnHide() {
  if (!userId || running) return;
  const dirty = [];
  for (const k of KINDS) for (const [id, e] of mem[k]) if (e.p) dirty.push({ kind: k, id, data: e.d, updatedAt: e.u, deleted: !!e.x });
  if (!dirty.length) return;
  const body = JSON.stringify({ records: dirty });
  if (body.length > 60000) return; // too large for a keep-alive request: the next open syncs it
  try {
    fetch('/api/sync', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body })
      .then((res) => {
        if (!res.ok) return;
        for (const r of dirty) {
          const e = mem[r.kind] && mem[r.kind].get(r.id);
          if (!e || e.u !== r.updatedAt) continue;
          if (e.x) { mem[r.kind].delete(r.id); persist(r.kind, r.id, null); } else { e.p = 0; persist(r.kind, r.id, e); }
        }
      }).catch(() => {});
  } catch (e) { /* the next open syncs it */ }
}

let timer = null;
let running = null;
let again = false;
export function scheduleSync(delay = 900) {
  clearTimeout(timer);
  timer = setTimeout(() => { sync(); }, delay);
}

export function sync() {
  if (!userId) return Promise.resolve(false);
  if (running) { again = true; return running; }
  const forUser = userId;
  running = (async () => {
    status.syncing = true;
    let changed = false, ok = false;
    try {
      // 1. Push what changed on this device.
      const dirty = [];
      for (const k of KINDS) for (const [id, e] of mem[k]) if (e.p) dirty.push({ kind: k, id, data: e.d, updatedAt: e.u, deleted: !!e.x });
      for (let i = 0; i < dirty.length; i += 100) {
        const chunk = dirty.slice(i, i + 100);
        await api('POST', '/api/sync', { records: chunk });
        if (userId !== forUser) return false;
        for (const r of chunk) {
          const e = mem[r.kind].get(r.id);
          if (!e || e.u !== r.updatedAt) continue; // edited again while the request was in flight
          if (e.x) { mem[r.kind].delete(r.id); persist(r.kind, r.id, null); } else { e.p = 0; persist(r.kind, r.id, e); }
        }
      }
      // 2. Pull what changed elsewhere.
      for (let guard = 0; guard < 20; guard++) {
        const res = await api('GET', '/api/sync?since=' + since);
        if (userId !== forUser) return false;
        for (const r of res.records) {
          since = Math.max(since, r.srvAt);
          if (!mem[r.kind]) continue;
          const cur = mem[r.kind].get(r.id);
          if (cur && (cur.u > r.updatedAt || (cur.u === r.updatedAt && cur.p))) continue; // ours is newer
          if (cur && cur.u === r.updatedAt && !cur.p) continue; // already have it
          if (r.deleted) { mem[r.kind].delete(r.id); persist(r.kind, r.id, null); } else {
            const e = { d: r.data, u: r.updatedAt, x: 0, p: 0 };
            mem[r.kind].set(r.id, e); persist(r.kind, r.id, e);
          }
          changed = true;
        }
        try { ls().setItem(prefix + 'since', String(since)); } catch (e) { /* ignore */ }
        if (res.records.length < 5000) break;
      }
      if (!status.pulled) { status.pulled = true; try { ls().setItem(prefix + 'pulled', '1'); } catch (e) { /* ignore */ } }
      status.error = ''; status.offline = false; status.lastSyncAt = Date.now();
      ok = true;
    } catch (err) {
      status.offline = !!err.offline;
      status.error = err.offline ? '' : err.message;
      if (err.status === 401) onAuthLost();
    } finally {
      status.syncing = false;
      running = null;
      emit();
      if (again) { again = false; scheduleSync(300); }
    }
    return ok;
  })();
  emit();
  return running;
}
