// Pure helpers: no DOM, no storage. Everything here is easy to test.

export const PALETTE = {
  red: { bg: '#D5382B', on: '#FFFFFF', dk: '#FF8A7A', label: 'Red' },
  blue: { bg: '#1F56C3', on: '#FFFFFF', dk: '#8DB2FF', label: 'Blue' },
  yellow: { bg: '#F2B705', on: '#171B1F', dk: '#F2B705', label: 'Yellow' },
  green: { bg: '#17784A', on: '#FFFFFF', dk: '#5FD08F', label: 'Green' },
  steel: { bg: '#566068', on: '#FFFFFF', dk: '#C4CBD0', label: 'Grey' }
};
export const colorOf = (name) => PALETTE[name] || PALETTE.steel;

export const KINDS = [
  ['barbell', 'Barbell'], ['dumbbell', 'Dumbbell'], ['machine', 'Machine'],
  ['cable', 'Cable'], ['body', 'Bodyweight'], ['other', 'Other']
];
export const GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Abs'];

// Standard kg plate colours: 25 red, 20 blue, 15 yellow, 10 green, 5 white.
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
export const PLATE_VIZ = {
  25: { w: 15, h: 74, c: '#D5382B', on: '#FFFFFF' },
  20: { w: 13, h: 74, c: '#1F56C3', on: '#FFFFFF' },
  15: { w: 12, h: 66, c: '#F2B705', on: '#171B1F' },
  10: { w: 10, h: 56, c: '#1E9456', on: '#FFFFFF' },
  5: { w: 9, h: 42, c: '#F2F4F5', on: '#171B1F' },
  2.5: { w: 8, h: 34, c: '#D5382B', on: '#FFFFFF' },
  1.25: { w: 6, h: 28, c: '#AEB6BC', on: '#171B1F' }
};

export const round2 = (n) => Math.round(n * 100) / 100;
export const fmt = (n) => String(round2(Number(n) || 0));
export const num = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');
export function clock(sec) {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (x) => (x < 10 ? '0' : '') + x;
  return h ? h + ':' + two(m) + ':' + two(r) : m + ':' + two(r);
}
export const setStr = (kg, reps) => (Number(kg) > 0 ? fmt(kg) + ' kg × ' + reps : reps + ' reps');
export const repRange = (ex) => (ex.lo === ex.hi ? String(ex.lo) : ex.lo + ' to ' + ex.hi) + ' ' + (ex.per || 'reps');
export function targetLine(ex, withRest) {
  if (ex.warm) return 'Warm-up';
  return ex.sets + (ex.sets === 1 ? ' set of ' : ' sets of ') + repRange(ex) + (withRest && ex.rest ? ', ' + clock(ex.rest) + ' rest' : '');
}

// Estimated one-rep max (Epley). A single is its own max.
export const e1rm = (kg, reps) => (reps <= 1 ? Number(kg) : Number(kg) * (1 + reps / 30));
// Ranks sets: heavier estimated max first, then more reps (so bodyweight sets still rank).
export const setScore = (s) => e1rm(s.kg, s.reps) * 1000 + Number(s.reps);
export function bestSet(sets) {
  let best = null;
  for (const s of sets || []) if (!best || setScore(s) > setScore(best)) best = s;
  return best;
}
export const volumeOf = (sets) => (sets || []).reduce((a, s) => a + (s.done === false ? 0 : Number(s.kg) * Number(s.reps)), 0);

// What to load on each side of the bar with the plates this gym has.
export function platesFor(total, bar, avail) {
  let side = (Number(total) - Number(bar)) / 2;
  const list = [];
  for (const p of PLATES) {
    if (avail && avail[p] === false) continue;
    while (side >= p - 0.0001) { list.push(p); side -= p; }
  }
  return { list, rest: Math.max(0, round2(side)) };
}

// Double progression: add a rep until the top of the range, then add weight and drop to the bottom.
export function suggest(ex, lastSets) {
  const n = Math.max(1, Number(ex.sets) || 1);
  const out = [];
  for (let i = 0; i < n; i++) {
    const l = lastSets && lastSets.length ? lastSets[Math.min(i, lastSets.length - 1)] : null;
    if (!l) out.push({ kg: 0, reps: ex.lo || 1, done: false });
    else if (l.reps >= ex.hi && l.kg > 0) out.push({ kg: round2(l.kg + (Number(ex.step) || 0)), reps: ex.lo, done: false });
    else out.push({ kg: l.kg, reps: Math.min(ex.hi || l.reps + 1, l.reps + 1), done: false });
  }
  return out;
}

// Dates (local time). Weeks start on Monday.
const DAY = 86400000;
export function startOfDay(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function weekStart(ts) { const d = new Date(startOfDay(ts)); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return d.getTime(); }
export function addDays(ts, n) { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); }
export function dayKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(ts, withYear) { const d = new Date(ts); return WD[d.getDay()] + ' ' + d.getDate() + ' ' + MO[d.getMonth()] + (withYear ? ' ' + d.getFullYear() : ''); }
export function shortDate(ts) { const d = new Date(ts); return d.getDate() + ' ' + MO[d.getMonth()]; }
export function ago(ts, now = Date.now()) {
  const n = Math.round((startOfDay(now) - startOfDay(ts)) / DAY);
  if (n <= 0) return 'today';
  if (n === 1) return 'yesterday';
  if (n < 14) return n + ' days ago';
  return 'on ' + shortDate(ts);
}

export function uid() {
  const a = new Uint8Array(9);
  globalThis.crypto.getRandomValues(a);
  return Date.now().toString(36) + Array.from(a, (b) => (b % 36).toString(36)).join('');
}

// Points for an SVG polyline, scaled into a w × h box.
export function chartPoints(vals, w, h, pad = 10) {
  if (!vals.length) return { pts: '', x: 0, y: 0, list: [] };
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const list = vals.map((v, i) => [
    vals.length === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (vals.length - 1),
    hi === lo ? h / 2 : pad + (h - 2 * pad) * (1 - (v - lo) / span)
  ]);
  const last = list[list.length - 1];
  return { pts: list.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' '), x: last[0], y: last[1], list };
}
