// The active workout. One record in the store, saved on every change so a closed tab,
// a dead battery or a second device can pick the session up where it stopped.
import * as store from './store.js';
import * as model from './model.js';
import { suggest, uid, setScore, bestSet } from './calc.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const firstOpen = (sets) => sets.findIndex((s) => !s.done);

export function start(dayId) {
  const day = model.program().days.find((d) => d.id === dayId);
  if (!day) return null;
  const w = {
    id: uid(), status: 'active', dayId: day.id, dayName: day.name, color: day.color,
    startedAt: Date.now(), endedAt: 0, touchedAt: Date.now(), exIdx: 0, sel: 0, restEndsAt: 0, restTotal: 0,
    exercises: day.exercises.map((e) => {
      const last = e.warm ? [] : model.lastSets(e.key).map((s) => ({ kg: s.kg, reps: s.reps }));
      const best = e.warm ? null : model.bestEver(e.key);
      return {
        key: e.key, name: e.name, lib: e.lib || null, kind: e.kind, grp: e.grp || '', warm: !!e.warm, note: e.note || '',
        lo: e.lo, hi: e.hi, rest: e.rest, step: e.step, per: e.per || '', ssNext: !!e.ssNext, planned: e.warm ? 1 : e.sets,
        last, bestBefore: best ? { kg: best.kg, reps: best.reps } : null,
        sets: e.warm ? [{ kg: 0, reps: 0, done: false }] : suggest(e, last)
      };
    })
  };
  store.put('workout', w.id, w);
  return w;
}

function update(fn) {
  const cur = model.active();
  if (!cur) return null;
  const w = clone(cur);
  const out = fn(w);
  if (out === false) return cur;
  store.put('workout', w.id, w);
  return w;
}

// Exercises joined with "superset with next" form one group: [first index, last index].
export function groupOf(w, idx) {
  let a = idx, b = idx;
  while (a > 0 && w.exercises[a - 1].ssNext) a--;
  while (b < w.exercises.length - 1 && w.exercises[b].ssNext) b++;
  return [a, b];
}

export function select(i) { return update((w) => { w.sel = i; }); }

export function goto(idx) {
  return update((w) => {
    w.exIdx = Math.max(0, Math.min(w.exercises.length - 1, idx));
    const n = firstOpen(w.exercises[w.exIdx].sets);
    w.sel = n < 0 ? 0 : n;
  });
}

export function setValue(field, value) {
  return update((w) => {
    const sets = w.exercises[w.exIdx].sets, s = sets[Math.min(w.sel, sets.length - 1)];
    if (field === 'kg') s.kg = Math.max(0, Math.min(1000, Math.round(value * 100) / 100));
    else s.reps = Math.max(1, Math.min(999, Math.round(value)));
  });
}
export function bump(field, delta) {
  const w = model.active();
  if (!w) return null;
  const sets = w.exercises[w.exIdx].sets, s = sets[Math.min(w.sel, sets.length - 1)];
  return setValue(field, (field === 'kg' ? s.kg : s.reps) + delta);
}

// Log set i of the current exercise, then move to whatever comes next.
export function logAt(i, autoRest = true) {
  return update((w) => {
    const idx = w.exIdx, e = w.exercises[idx];
    if (!e.sets[i]) return false;
    e.sets[i].done = true;
    e.sets[i].at = Date.now();
    w.touchedAt = Date.now();
    // First time with this exercise: carry the weight to the sets still at 0, so it is typed once.
    if (e.sets[i].kg > 0) for (const later of e.sets.slice(i + 1)) if (!later.done && !later.kg) later.kg = e.sets[i].kg;
    const [a, b] = groupOf(w, idx);
    let rest = e.rest;
    let moved = false;
    if (a !== b) {
      if (idx < b) {
        // Straight to the next exercise of the superset, same set number, no rest.
        const nx = w.exercises[idx + 1];
        if (nx.sets[i] && !nx.sets[i].done) { w.exIdx = idx + 1; w.sel = i; rest = 0; moved = true; }
      }
      if (!moved && idx === b) {
        // Round finished: rest, then back to the first exercise that still has a set to do.
        for (let j = a; j <= b; j++) {
          const n = firstOpen(w.exercises[j].sets);
          if (n >= 0) { w.exIdx = j; w.sel = n; moved = true; break; }
        }
      }
    }
    if (!moved) { const n = firstOpen(e.sets); w.sel = n < 0 ? i : n; }
    if (rest > 0 && autoRest) { w.restEndsAt = Date.now() + rest * 1000; w.restTotal = rest; } else { w.restEndsAt = 0; w.restTotal = 0; }
  });
}
export function toggle(i, autoRest = true) {
  const w = model.active();
  if (!w) return null;
  const s = w.exercises[w.exIdx].sets[i];
  if (!s) return w;
  if (!s.done) return logAt(i, autoRest);
  return update((x) => { const t = x.exercises[x.exIdx].sets[i]; t.done = false; delete t.at; x.sel = i; x.restEndsAt = 0; });
}
export function logSelected(autoRest = true) {
  const w = model.active();
  if (!w) return null;
  const sets = w.exercises[w.exIdx].sets, i = Math.min(w.sel, sets.length - 1);
  if (sets[i].done) { const n = firstOpen(sets); return n >= 0 ? select(n) : w; }
  return logAt(i, autoRest);
}
export function addSet() {
  return update((w) => {
    const sets = w.exercises[w.exIdx].sets, l = sets[sets.length - 1];
    sets.push({ kg: l ? l.kg : 0, reps: l ? l.reps : w.exercises[w.exIdx].lo || 1, done: false });
    w.sel = sets.length - 1;
  });
}
export function removeSet(i) {
  return update((w) => {
    const sets = w.exercises[w.exIdx].sets;
    if (sets.length <= 1) return false;
    sets.splice(i, 1);
    w.sel = Math.min(w.sel, sets.length - 1);
  });
}
export function warmDone() {
  return update((w) => {
    w.exercises[w.exIdx].sets[0].done = true;
    w.touchedAt = Date.now();
    if (w.exIdx < w.exercises.length - 1) { w.exIdx += 1; const n = firstOpen(w.exercises[w.exIdx].sets); w.sel = n < 0 ? 0 : n; }
  });
}
export function restAdd(sec) {
  return update((w) => {
    const left = Math.max(0, w.restEndsAt - Date.now());
    w.restEndsAt = Date.now() + left + sec * 1000;
    w.restTotal = Math.max(w.restTotal, Math.round((left + sec * 1000) / 1000));
  });
}
export function restStop() { return update((w) => { if (!w.restEndsAt) return false; w.restEndsAt = 0; w.restTotal = 0; }); }

// Is this logged set the best ever for its exercise (and the best of this session)?
export function recordIndex(e) {
  if (e.warm || !e.bestBefore) return -1;
  const done = e.sets.filter((s) => s.done);
  const top = bestSet(done);
  if (!top || setScore(top) <= setScore(e.bestBefore) + 0.0001) return -1;
  return e.sets.indexOf(top);
}

export function finish() {
  const cur = model.active();
  if (!cur) return null;
  const w = clone(cur);
  const now = Date.now();
  // Left open for hours? Count the session up to shortly after the last logged set.
  w.endedAt = now - (w.touchedAt || now) > 30 * 60 * 1000 ? (w.touchedAt || now) + 60 * 1000 : now;
  w.status = 'done';
  w.restEndsAt = 0; w.restTotal = 0;
  for (const e of w.exercises) e.sets = e.sets.filter((s) => s.done).map((s) => ({ kg: s.kg, reps: s.reps, at: s.at }));
  store.put('workout', w.id, w);
  return w;
}
export function discard() {
  const cur = model.active();
  if (cur) store.del('workout', cur.id);
}
export function reopen(id) {
  const w = model.workout(id);
  if (!w || model.active()) return null;
  const c = clone(w);
  c.status = 'active'; c.endedAt = 0;
  for (const e of c.exercises) e.sets = e.sets.map((s) => Object.assign({}, s, { done: true }));
  store.put('workout', c.id, c);
  return c;
}
