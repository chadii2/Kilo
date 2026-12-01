import * as model from './model.js';
import * as store from './store.js';
import * as session from './session.js';
import { nav, confirmSheet, toast } from './ui.js';
import { e1rm, fmt, dayKey } from './calc.js';

// Rough session length: work time plus rest for every set, rounded to 5 minutes.
export function estMinutes(day) {
  let t = 0;
  for (const e of day.exercises) t += e.warm ? 300 : e.sets * ((e.rest || 0) + 45);
  return Math.max(5, Math.round(t / 300) * 5);
}
export function dayMeta(day) {
  const n = day.exercises.length;
  if (!n) return 'No exercises yet';
  return n + (n === 1 ? ' exercise' : ' exercises') + ', about ' + estMinutes(day) + ' min';
}

// Consecutive exercises joined by "superset with next" are shown and trained as one group.
export function groups(exercises) {
  const out = [];
  let cur = null;
  exercises.forEach((e, i) => {
    if (cur) cur.items.push({ e, i }); else { cur = { items: [{ e, i }] }; out.push(cur); }
    if (!e.ssNext || i === exercises.length - 1) cur = null;
  });
  return out;
}

export async function startDay(dayId) {
  const act = model.active();
  if (act && act.dayId === dayId) { nav('/log'); return; }
  if (act) {
    const ok = await confirmSheet({
      title: 'Start a new workout?',
      body: 'Your ' + act.dayName + ' workout is still in progress. Starting a new one discards it.',
      yes: 'Discard and start', no: 'Keep ' + act.dayName, danger: true
    });
    if (!ok) return;
    session.discard();
  }
  const w = session.start(dayId);
  if (w) nav('/log'); else toast('That day no longer exists.');
}

// The exercise library (870+ movements with how-to steps), loaded the first time it is needed.
let libPromise = null;
export function loadLibrary() {
  if (!libPromise) {
    libPromise = fetch('/data/exercises.json').then((r) => { if (!r.ok) throw new Error('library'); return r.json(); })
      .catch((e) => { libPromise = null; throw e; });
  }
  return libPromise;
}

export function exportCsv() {
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const rows = [['date', 'workout', 'exercise', 'set', 'kg', 'reps', 'estimated_1rm_kg'].join(',')];
  for (const w of model.doneWorkouts()) {
    for (const x of w.exercises) {
      if (x.warm) continue;
      x.sets.forEach((s, i) => rows.push([dayKey(w.endedAt), q(w.dayName), q(x.name), i + 1, fmt(s.kg), s.reps, fmt(e1rm(s.kg, s.reps))].join(',')));
    }
  }
  rows.push('');
  rows.push(['date', 'body_weight_kg'].join(','));
  for (const b of model.weighIns()) rows.push([dayKey(b.at), fmt(b.kg)].join(','));
  saveFile('kilo-export-' + dayKey(Date.now()) + '.csv', rows.join('\n'), 'text/csv');
}

// Hand a file to the phone: the share sheet where it exists, a normal download elsewhere.
function saveFile(name, text, type) {
  const blob = new Blob([text], { type });
  try {
    const file = new File([blob], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(() => {}); return; }
  } catch (e) { /* fall through to a plain download */ }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// A complete copy of the account (program, settings, workouts, weigh-ins) that can be restored later,
// on this server or on a new one.
export function exportBackup() {
  const records = store.exportAll();
  saveFile('kilo-backup-' + dayKey(Date.now()) + '.json', JSON.stringify({ app: 'kilo', version: 1, exportedAt: new Date().toISOString(), records }), 'application/json');
  return records.length;
}
export async function restoreBackup(file) {
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch (e) { toast('That file could not be read. Choose a Kilo backup file.'); return; }
  if (!parsed || parsed.app !== 'kilo' || !Array.isArray(parsed.records)) { toast('That is not a Kilo backup file.'); return; }
  const workouts = parsed.records.filter((r) => r && r.kind === 'workout').length;
  const ok = await confirmSheet({
    title: 'Restore this backup?',
    body: 'It holds ' + workouts + (workouts === 1 ? ' workout' : ' workouts') + ' from ' + String(parsed.exportedAt || '').slice(0, 10) + '. Your program and settings are replaced by the ones in the backup. Workouts are added to what is already here.',
    yes: 'Restore backup'
  });
  if (!ok) return;
  const n = store.importAll(parsed.records);
  toast(n + ' items restored');
}
