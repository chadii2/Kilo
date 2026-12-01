// Questions the screens ask about your data: program, history, records, weekly numbers.
import * as store from './store.js';
import { DEFAULT_SETTINGS, defaultProgram } from './seed.js';
import { bestSet, setScore, e1rm, weekStart, addDays, startOfDay, dayKey } from './calc.js';

const cache = new Map();
function memo(name, fn) {
  const rev = store.getRev();
  const hit = cache.get(name);
  if (hit && hit.rev === rev) return hit.value;
  const value = fn();
  cache.set(name, { rev, value });
  return value;
}

export function program() { return store.get('program', 'main') || { days: [] }; }
export function saveProgram(p) { store.put('program', 'main', p); }
export function settings() {
  const s = store.get('settings', 'main') || {};
  return Object.assign({}, DEFAULT_SETTINGS, s, { plates: Object.assign({}, DEFAULT_SETTINGS.plates, s.plates || {}) });
}
export function saveSettings(patch) { store.put('settings', 'main', Object.assign(settings(), patch)); }
// First sign-in on a brand-new account: start from the Push / Pull / Legs program.
export function ensureDefaults() {
  if (!store.status.pulled) return false;
  if (!store.get('program', 'main')) saveProgram(defaultProgram());
  if (!store.get('settings', 'main')) store.put('settings', 'main', DEFAULT_SETTINGS);
  return true;
}

export function doneWorkouts() {
  return memo('done', () => store.all('workout').filter((w) => w.status === 'done').sort((a, b) => a.endedAt - b.endedAt));
}
export function active() {
  return memo('active', () => store.all('workout').filter((w) => w.status === 'active').sort((a, b) => b.startedAt - a.startedAt)[0] || null);
}
export const workout = (id) => store.get('workout', id);

// Per exercise: one entry per finished session, oldest first, with records flagged.
function index() {
  return memo('index', () => {
    const byKey = new Map();
    const prs = new Map(); // workout id -> [{name, now, prev}]
    for (const w of doneWorkouts()) {
      for (const x of w.exercises || []) {
        if (x.warm) continue;
        const sets = (x.sets || []).filter((s) => s.done !== false);
        if (!sets.length) continue;
        const best = bestSet(sets);
        const list = byKey.get(x.key) || [];
        let prevBest = null;
        for (const h of list) if (!prevBest || setScore(h.best) > setScore(prevBest)) prevBest = h.best;
        const entry = { at: w.endedAt, wid: w.id, name: x.name, sets, best, e1: e1rm(best.kg, best.reps), pr: false, prev: prevBest };
        if (prevBest && setScore(best) > setScore(prevBest) + 0.0001) {
          entry.pr = true;
          const l = prs.get(w.id) || [];
          l.push({ key: x.key, name: x.name, now: best, prev: prevBest });
          prs.set(w.id, l);
        }
        list.push(entry);
        byKey.set(x.key, list);
      }
    }
    return { byKey, prs };
  });
}
export const history = (key) => index().byKey.get(key) || [];
export const recordsIn = (workoutId) => index().prs.get(workoutId) || [];
export function lastSets(key) { const h = history(key); return h.length ? h[h.length - 1].sets : []; }
export function bestEver(key) {
  let b = null;
  for (const h of history(key)) if (!b || setScore(h.best) > setScore(b)) b = h.best;
  return b;
}
// Exercises that have history, most-trained first.
export function trainedExercises() {
  return memo('trained', () => Array.from(index().byKey.entries())
    .map(([key, list]) => ({ key, name: list[list.length - 1].name, count: list.length, best: bestEver(key), last: list[list.length - 1].at }))
    .sort((a, b) => b.count - a.count || b.last - a.last));
}

// The exercise definition: from the program, or from the last workout that used it.
export function findExercise(key) {
  for (const d of program().days) for (const e of d.exercises) if (e.key === key) return { ex: e, day: d };
  const ws = doneWorkouts();
  for (let i = ws.length - 1; i >= 0; i--) for (const x of ws[i].exercises) if (x.key === key) return { ex: x, day: null };
  const a = active();
  if (a) for (const x of a.exercises) if (x.key === key) return { ex: x, day: null };
  return null;
}

// Days run in rotation: the next one is the day after the last session you finished.
export function nextDay() {
  const days = program().days;
  if (!days.length) return null;
  const ws = doneWorkouts();
  for (let i = ws.length - 1; i >= 0; i--) {
    const at = days.findIndex((d) => d.id === ws[i].dayId);
    if (at >= 0) return days[(at + 1) % days.length];
  }
  return days[0];
}
export function lastDone(dayId) {
  const ws = doneWorkouts();
  for (let i = ws.length - 1; i >= 0; i--) if (ws[i].dayId === dayId) return ws[i];
  return null;
}

export function workoutVolume(w) {
  let v = 0;
  for (const x of w.exercises || []) if (!x.warm) for (const s of x.sets || []) if (s.done !== false) v += Number(s.kg) * Number(s.reps);
  return v;
}
export function workoutSets(w) {
  let n = 0;
  for (const x of w.exercises || []) if (!x.warm) for (const s of x.sets || []) if (s.done !== false) n++;
  return n;
}
export const workoutSeconds = (w) => Math.max(0, Math.round(((w.endedAt || Date.now()) - w.startedAt) / 1000));

export function weekView(now = Date.now()) {
  return memo('week:' + dayKey(now), () => {
    const start = weekStart(now), end = addDays(start, 7);
    const ws = doneWorkouts().filter((w) => w.endedAt >= start && w.endedAt < end);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const a = addDays(start, i), b = addDays(start, i + 1);
      const hit = ws.filter((w) => w.endedAt >= a && w.endedAt < b);
      days.push({ ts: a, today: startOfDay(now) === a, future: a > startOfDay(now), workout: hit[hit.length - 1] || null });
    }
    let volume = 0, records = 0;
    for (const w of ws) { volume += workoutVolume(w); records += recordsIn(w.id).length; }
    return { days, sessions: ws.length, volume, records };
  });
}
export function weeklyVolumes(weeks = 8, now = Date.now()) {
  return memo('wv:' + weeks + ':' + dayKey(now), () => {
    const out = [];
    const ws = doneWorkouts();
    for (let i = weeks - 1; i >= 0; i--) {
      const a = addDays(weekStart(now), -7 * i), b = addDays(a, 7);
      let v = 0;
      for (const w of ws) if (w.endedAt >= a && w.endedAt < b) v += workoutVolume(w);
      out.push({ start: a, volume: v });
    }
    return out;
  });
}
export function groupSetsThisWeek(now = Date.now()) {
  return memo('gs:' + dayKey(now), () => {
    const start = weekStart(now), end = addDays(start, 7), n = {};
    for (const w of doneWorkouts()) {
      if (w.endedAt < start || w.endedAt >= end) continue;
      for (const x of w.exercises || []) if (!x.warm && x.grp) n[x.grp] = (n[x.grp] || 0) + (x.sets || []).filter((s) => s.done !== false).length;
    }
    return n;
  });
}
export function calendar(weeks = 5, now = Date.now()) {
  return memo('cal:' + weeks + ':' + dayKey(now), () => {
    const byDay = new Map();
    for (const w of doneWorkouts()) byDay.set(dayKey(w.endedAt), w);
    const first = addDays(weekStart(now), -7 * (weeks - 1)), today = startOfDay(now), cells = [];
    for (let i = 0; i < weeks * 7; i++) {
      const ts = addDays(first, i);
      cells.push({ ts, workout: byDay.get(dayKey(ts)) || null, today: ts === today, future: ts > today });
    }
    return cells;
  });
}

export function weighIns() {
  return memo('bw', () => store.all('bodyweight').sort((a, b) => a.at - b.at));
}
