'use strict';
// Checks the offline workout logic (no server, no browser): npm test
const test = require('node:test');
const assert = require('node:assert/strict');

// A tiny localStorage and a network that is always down.
const mem = new Map();
globalThis.localStorage = {
  get length() { return mem.size; },
  key: (i) => Array.from(mem.keys())[i],
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); }
};
globalThis.fetch = async () => { throw new Error('offline'); };

let store, model, session, calc;
test.before(async () => {
  calc = await import('../public/js/calc.js');
  store = await import('../public/js/store.js');
  model = await import('../public/js/model.js');
  session = await import('../public/js/session.js');
  store.open('u1');
  store.status.pulled = true;
  model.ensureDefaults();
});

test('maths: estimated max, plates, progression', () => {
  assert.equal(calc.e1rm(100, 1), 100);
  assert.equal(Math.round(calc.e1rm(90, 8)), 114);
  assert.deepEqual(calc.platesFor(92.5, 20, {}).list, [25, 10, 1.25]);
  assert.deepEqual(calc.platesFor(92.5, 20, { 1.25: false }), { list: [25, 10], rest: 1.25 });
  const ex = { sets: 3, lo: 6, hi: 8, step: 2.5 };
  assert.deepEqual(calc.suggest(ex, []).map((s) => [s.kg, s.reps]), [[0, 6], [0, 6], [0, 6]]);
  assert.deepEqual(calc.suggest(ex, [{ kg: 90, reps: 8 }, { kg: 90, reps: 6 }]).map((s) => [s.kg, s.reps]), [[92.5, 6], [90, 7], [90, 7]]);
  assert.equal(calc.clock(3725), '1:02:05');
});

test('the default program is Push, Pull, Legs and Push is next', () => {
  assert.deepEqual(model.program().days.map((d) => d.name), ['Push', 'Pull', 'Legs']);
  assert.equal(model.nextDay().id, 'push');
});

function runWholeWorkout(dayId, tweak) {
  let w = session.start(dayId);
  let guard = 0;
  while (guard++ < 400) {
    w = model.active();
    const e = w.exercises[w.exIdx];
    if (e.warm && !e.sets[0].done) { session.warmDone(); continue; }
    const open = e.sets.findIndex((s) => !s.done);
    if (open >= 0) {
      if (w.sel !== open) session.select(open);
      if (tweak) tweak(model.active());
      session.logSelected();
      continue;
    }
    const next = w.exercises.findIndex((x) => x.sets.some((s) => !s.done));
    if (next < 0) break;
    session.goto(next);
  }
  return session.finish();
}

test('a first Legs session: superset alternates, rest starts, session is saved', () => {
  const w0 = session.start('legs');
  assert.equal(w0.exercises.length, 9);
  assert.equal(w0.exercises[0].warm, true);
  session.warmDone();
  let w = model.active();
  assert.equal(w.exercises[w.exIdx].name, 'Leg press');
  session.setValue('kg', 140); session.setValue('reps', 12);
  session.logSelected();
  w = model.active();
  assert.equal(w.exercises[1].sets[0].done, true);
  assert.equal(w.sel, 1);
  assert.ok(w.restEndsAt > Date.now() + 100000, 'rest timer runs for 2 minutes');
  // Jump to the superset: leg extension -> lying curls without rest, then back.
  session.goto(3);
  session.setValue('kg', 45);
  session.logSelected();
  w = model.active();
  assert.equal(w.exercises[w.exIdx].name, 'Lying curls hamstrings');
  assert.equal(w.sel, 0);
  assert.equal(w.restEndsAt, 0, 'no rest inside the superset');
  session.setValue('kg', 35);
  session.logSelected();
  w = model.active();
  assert.equal(w.exercises[w.exIdx].name, 'Leg extension');
  assert.equal(w.sel, 1);
  assert.ok(w.restEndsAt > 0, 'rest after the second exercise');
  session.discard();
  assert.equal(model.active(), null);

  const done = runWholeWorkout('legs', (a) => { const s = a.exercises[a.exIdx].sets[a.sel]; if (s.kg === 0) session.setValue('kg', 50); });
  assert.equal(done.status, 'done');
  assert.equal(model.doneWorkouts().length, 1);
  assert.equal(model.workoutSets(done), 27);
  assert.equal(model.nextDay().id, 'push');
  assert.equal(model.recordsIn(done.id).length, 0, 'a first session sets baselines, not records');
});

test('a second Legs session suggests progress and detects records', () => {
  const w = session.start('legs');
  const squat = w.exercises.find((e) => e.key === 'squat');
  assert.equal(squat.last.length, 4);
  assert.deepEqual([squat.sets[0].kg, squat.sets[0].reps], [50, 7], 'one more rep than last time');
  session.discard();
  const done = runWholeWorkout('legs');
  assert.ok(model.recordsIn(done.id).length >= 5);
  assert.equal(model.history('squat').length, 2);
  assert.equal(model.weekView().sessions, 2);
  assert.ok(model.weekView().volume > 0);
  assert.equal(model.groupSetsThisWeek().Legs, 48);
  assert.equal(model.trainedExercises().length, 8);
});

test('changes wait on the device while offline', async () => {
  assert.ok(store.pendingCount() > 0);
  assert.equal(await store.sync(), false);
  assert.equal(store.status.offline, true);
  // Reopening the store reads everything back from the device.
  store.close(); store.open('u1');
  assert.equal(model.doneWorkouts().length, 2);
});
