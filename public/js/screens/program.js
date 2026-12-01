import { html, useState, useEffect, useMemo } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import { Icon, Pic, NumInput, nav, back, replace, confirmSheet, toast } from '../ui.js';
import { colorOf, PALETTE, KINDS, GROUPS, targetLine, bestSet, setStr, ago, uid } from '../calc.js';
import { dayMeta, groups, startDay, loadLibrary } from '../helpers.js';
import { defaultsFor } from '../seed.js';

function mutateProgram(fn) {
  const p = JSON.parse(JSON.stringify(model.program()));
  const out = fn(p);
  if (out !== false) model.saveProgram(p);
}
function mutateDay(dayId, fn) {
  mutateProgram((p) => { const d = p.days.find((x) => x.id === dayId); return d ? fn(d, p) : false; });
}

// ---------- Program: every training day ----------
export function ProgramList() {
  const prog = model.program();
  const next = model.nextDay();
  const act = model.active();
  function addDay() {
    const id = 'd' + uid();
    const used = prog.days.map((d) => d.color);
    const color = Object.keys(PALETTE).find((c) => !used.includes(c)) || 'steel';
    mutateProgram((p) => { p.days.push({ id, name: 'New day', color, exercises: [] }); });
    nav('/day/' + id + '/edit');
  }
  return html`<div class="pad" style="gap:14px">
    <div>
      <h1 class="disp title">Program</h1>
      <p class="muted" style="margin-top:6px">${prog.days.length > 1 ? 'Your days run in rotation, top to bottom. Tap a day to see its exercises.' : 'Tap a day to see its exercises.'}</p>
    </div>
    ${prog.days.map((d) => {
      const c = colorOf(d.color), last = model.lastDone(d.id);
      const tag = act && act.dayId === d.id ? 'In progress' : next && next.id === d.id ? 'Next up' : last ? 'Last done ' + ago(last.endedAt) : 'Not done yet';
      return html`<button type="button" class="daycard" style=${'--accent:' + c.bg + ';--on:' + c.on} onClick=${() => nav('/day/' + d.id)}>
        <span class="row between" style="align-items:baseline">
          <span class="disp name">${d.name}</span>
          <span class="b none" style="font-size:14px">${tag}</span>
        </span>
        <span style="font-weight:500">${dayMeta(d)}</span>
        ${d.exercises.length > 0 && html`<span class="thumbs">${d.exercises.slice(0, 6).map((e) => html`<${Pic} lib=${e.lib} cls="s44" />`)}</span>`}
      </button>`;
    })}
    <button type="button" class="btn line" onClick=${addDay}><${Icon} name="plus" /> Add a day</button>
  </div>`;
}

// ---------- One day: the exercise list ----------
export function DayView({ id }) {
  const day = model.program().days.find((d) => d.id === id);
  if (!day) return html`<div class="screen"><div class="topbar"><button class="icon-btn" aria-label="Back" onClick=${() => nav('/program')}><${Icon} name="back" /></button></div><div class="pad"><div class="empty"><span class="b">This day was removed</span></div></div></div>`;
  const c = colorOf(day.color), act = model.active(), last = model.lastDone(day.id);
  const running = act && act.dayId === day.id;
  const missing = (day.expected || 0) - day.exercises.length;
  const row = (e) => {
    let line = 'Nothing to log';
    if (!e.warm) {
      const sets = running ? (act.exercises.find((x) => x.key === e.key) || {}).sets : null;
      const done = sets ? sets.filter((s) => s.done).length : 0;
      const b = bestSet(model.lastSets(e.key));
      line = done ? done + ' of ' + sets.length + ' sets logged' : b ? 'Last time ' + setStr(b.kg, b.reps) : 'Not logged yet';
    }
    return html`<button type="button" class="exrow" onClick=${() => nav('/exercise/' + encodeURIComponent(e.key))}>
      <${Pic} lib=${e.lib} cls="s64" />
      <span class="grow stack" style="gap:2px">
        <span class="t">${e.name}</span>
        <span class="small muted">${e.warm ? e.note || 'Warm-up' : targetLine(e)}</span>
        <span class="small muted">${line}</span>
      </span>
      <span class="none muted"><${Icon} name="fwd" /></span>
    </button>`;
  };
  return html`<div class="screen flush">
    <div class="dayhead" style=${'--accent:' + c.bg + ';--on:' + c.on}>
      <div class="row between">
        <button type="button" class="icon-btn" style="margin-left:-10px" aria-label="Back" onClick=${() => back('/program')}><${Icon} name="back" /></button>
        <button type="button" class="btn text" style="width:auto;padding:0 4px" onClick=${() => nav('/day/' + day.id + '/edit')}><${Icon} name="edit" size=${20} /> Edit</button>
      </div>
      <div class="row between" style="align-items:baseline">
        <h1 class="disp name">${day.name}</h1>
        <span class="b none" style="font-size:14px">${running ? 'In progress' : last ? 'Last done ' + ago(last.endedAt) : 'Not done yet'}</span>
      </div>
      <div style="font-weight:500;margin-top:6px">${dayMeta(day)}</div>
    </div>
    <div class="scroll">
      <div class="exlist">
        ${groups(day.exercises).map((g) => g.items.length > 1
          ? html`<div class="ssgroup">
              <div class="small" style="font-weight:700;padding:2px 6px 0">Superset: alternate these, rest after the last one</div>
              ${g.items.map((it) => row(it.e))}
            </div>`
          : row(g.items[0].e))}
        ${!day.exercises.length && html`<div class="empty">
          <span class="b">No exercises in this day yet</span>
          <span class="small muted">Tap Edit to add some from the library of 870 exercises.</span>
        </div>`}
        ${missing > 0 && html`<button type="button" class="empty" style="text-align:left;background:transparent;width:100%" onClick=${() => nav('/day/' + day.id + '/edit')}>
          <span class="b">${missing} more ${missing === 1 ? 'exercise' : 'exercises'} to add</span>
          <span class="small muted">Your original list has ${day.expected}. Tap here to add the rest and set your sets, reps and rest.</span>
        </button>`}
      </div>
    </div>
    <div class="cta">
      <button type="button" class="btn ink" disabled=${!day.exercises.length} onClick=${() => startDay(day.id)}>${running ? 'Resume workout' : 'Start workout'}</button>
    </div>
  </div>`;
}

// ---------- Editing a day ----------
function Field({ label, value, decimal, onCommit, max }) {
  return html`<label>${label}<${NumInput} cls="mini" value=${value} decimal=${!!decimal} label=${label} max=${max || 999} onCommit=${onCommit} /></label>`;
}

export function DayEdit({ id }) {
  const day = model.program().days.find((d) => d.id === id);
  useEffect(() => { if (!day) replace('/program'); }, [!day]);
  if (!day) return null;
  const setEx = (i, patch) => mutateDay(id, (d) => { Object.assign(d.exercises[i], patch); });
  const move = (i, by) => mutateDay(id, (d) => {
    const j = i + by;
    if (j < 0 || j >= d.exercises.length) return false;
    const [x] = d.exercises.splice(i, 1);
    d.exercises.splice(j, 0, x);
    d.exercises.forEach((e, n) => { if (n === d.exercises.length - 1) e.ssNext = false; });
  });
  async function remove(i) {
    const ok = await confirmSheet({ title: 'Remove ' + day.exercises[i].name + '?', body: 'Its history stays in your records.', yes: 'Remove', danger: true });
    if (ok) mutateDay(id, (d) => { d.exercises.splice(i, 1); if (d.exercises.length) d.exercises[d.exercises.length - 1].ssNext = false; if (d.expected) d.expected = 0; });
  }
  async function removeDay() {
    const ok = await confirmSheet({ title: 'Delete ' + day.name + '?', body: 'The day leaves your program. Workouts you already logged stay in your history.', yes: 'Delete day', danger: true });
    if (!ok) return;
    mutateProgram((p) => { p.days = p.days.filter((d) => d.id !== id); });
    replace('/program');
  }
  const moveDay = (by) => mutateProgram((p) => {
    const i = p.days.findIndex((d) => d.id === id), j = i + by;
    if (j < 0 || j >= p.days.length) return false;
    const [x] = p.days.splice(i, 1);
    p.days.splice(j, 0, x);
  });
  const days = model.program().days, at = days.findIndex((d) => d.id === id);

  return html`<div class="screen">
    <div class="topbar">
      <button type="button" class="icon-btn" aria-label="Back" onClick=${() => back('/day/' + id)}><${Icon} name="back" /></button>
      <span class="b">Edit day</span>
      <button type="button" class="btn text" style="width:auto;padding:0 8px" onClick=${() => back('/day/' + id)}>Done</button>
    </div>
    <div class="scroll">
      <div class="pad" style="gap:14px;padding-top:8px">
        <div class="field">
          <label for="day-name">Day name</label>
          <input id="day-name" class="input" type="text" maxlength="24" value=${day.name} onChange=${(e) => { const v = e.target.value.trim(); if (v) mutateDay(id, (d) => { d.name = v; }); }} />
        </div>
        <div class="row between">
          <div class="swatches" role="group" aria-label="Day colour">
            ${Object.keys(PALETTE).map((k) => html`<button type="button" class="swatch" style=${'background:' + PALETTE[k].bg} aria-label=${PALETTE[k].label} aria-pressed=${String(day.color === k)} onClick=${() => mutateDay(id, (d) => { d.color = k; })}></button>`)}
          </div>
          ${days.length > 1 && html`<div class="row" style="gap:6px">
            <button type="button" class="icon-btn box" aria-label="Move this day earlier in the rotation" disabled=${at === 0} onClick=${() => moveDay(-1)}><${Icon} name="up" /></button>
            <button type="button" class="icon-btn box" aria-label="Move this day later in the rotation" disabled=${at === days.length - 1} onClick=${() => moveDay(1)}><${Icon} name="down" /></button>
          </div>`}
        </div>

        <h2 class="h2" style="margin-top:6px">Exercises</h2>
        ${day.exercises.map((e, i) => html`<div class="editcard" key=${e.key}>
          <div class="row">
            <${Pic} lib=${e.lib} cls="s44" />
            <input class="input grow" style="height:44px;padding:0 12px;font-weight:600" type="text" maxlength="60" aria-label="Exercise name" value=${e.name}
              onChange=${(ev) => { const v = ev.target.value.trim(); if (v) setEx(i, { name: v }); }} />
            <button type="button" class="icon-btn" style="color:var(--danger)" aria-label=${'Remove ' + e.name} onClick=${() => remove(i)}><${Icon} name="trash" size=${22} /></button>
          </div>
          ${!e.warm && html`<div class="editgrid">
            <${Field} label="Sets" value=${e.sets} max=${12} onCommit=${(v) => setEx(i, { sets: Math.max(1, v) })} />
            <${Field} label="Reps from" value=${e.lo} onCommit=${(v) => setEx(i, { lo: Math.max(1, v), hi: Math.max(e.hi, Math.max(1, v)) })} />
            <${Field} label="Reps to" value=${e.hi} onCommit=${(v) => setEx(i, { hi: Math.max(e.lo, v) })} />
            <${Field} label="Rest, sec" value=${e.rest} max=${900} onCommit=${(v) => setEx(i, { rest: v })} />
            <${Field} label="Step, kg" value=${e.step} decimal max=${50} onCommit=${(v) => setEx(i, { step: v })} />
          </div>`}
          ${!e.warm && html`<div class="row">
            <select class="select grow" aria-label="Equipment" value=${e.kind} onChange=${(ev) => setEx(i, { kind: ev.target.value })}>
              ${KINDS.map(([k, label]) => html`<option value=${k}>${label}</option>`)}
            </select>
            <select class="select grow" aria-label="Muscle group" value=${e.grp || ''} onChange=${(ev) => setEx(i, { grp: ev.target.value })}>
              <option value="">No group</option>
              ${GROUPS.map((g) => html`<option value=${g}>${g}</option>`)}
            </select>
          </div>`}
          <div class="row between">
            <div class="row" style="gap:6px">
              <button type="button" class="icon-btn box" aria-label=${'Move ' + e.name + ' up'} disabled=${i === 0} onClick=${() => move(i, -1)}><${Icon} name="up" /></button>
              <button type="button" class="icon-btn box" aria-label=${'Move ' + e.name + ' down'} disabled=${i === day.exercises.length - 1} onClick=${() => move(i, 1)}><${Icon} name="down" /></button>
            </div>
            <button type="button" class="togglerow" aria-pressed=${String(!!e.warm)} onClick=${() => setEx(i, { warm: !e.warm, ssNext: false })}>Warm-up, nothing to log<span class="switch"></span></button>
          </div>
          ${!e.warm && i < day.exercises.length - 1 && !day.exercises[i + 1].warm && html`<button type="button" class="togglerow wide" aria-pressed=${String(!!e.ssNext)} onClick=${() => setEx(i, { ssNext: !e.ssNext })}>Superset with the next exercise<span class="switch"></span></button>`}
        </div>`)}
        <button type="button" class="btn ink" onClick=${() => nav('/add/' + id)}><${Icon} name="plus" /> Add exercise</button>
        <button type="button" class="btn text danger" onClick=${removeDay}>Delete this day</button>
      </div>
    </div>
  </div>`;
}

// ---------- Adding an exercise from the library ----------
export function AddExercise({ dayId }) {
  const [lib, setLib] = useState(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [grp, setGrp] = useState('');
  useEffect(() => { loadLibrary().then(setLib).catch(() => setFailed(true)); }, []);
  const day = model.program().days.find((d) => d.id === dayId);
  const results = useMemo(() => {
    if (!lib) return [];
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const x of lib) {
      if (grp && x.g !== grp) continue;
      if (!grp && !words.length && x.c !== 'strength') continue;
      const name = x.n.toLowerCase();
      if (words.every((w) => name.includes(w))) { out.push(x); if (out.length >= 60) break; }
    }
    return out;
  }, [lib, q, grp]);
  useEffect(() => { if (!day) replace('/program'); }, [!day]);
  if (!day) return null;

  function add(entry) {
    if (day.exercises.some((e) => e.key === entry.key)) { toast('That exercise is already in ' + day.name + '.'); return; }
    mutateDay(dayId, (d) => { d.exercises.push(entry); });
    toast('Added ' + entry.name);
    back('/day/' + dayId + '/edit');
  }
  const fromLib = (x) => add(Object.assign({ key: x.i, name: x.n, lib: x.i, kind: x.k, grp: x.g }, defaultsFor(x.k)));
  const custom = () => add(Object.assign({ key: 'c' + uid(), name: q.trim().slice(0, 60), lib: null, kind: 'other', grp: grp || '' }, defaultsFor('other')));

  return html`<div class="screen">
    <div class="topbar">
      <button type="button" class="icon-btn" aria-label="Back" onClick=${() => back('/day/' + dayId + '/edit')}><${Icon} name="back" /></button>
      <span class="b">Add to ${day.name}</span>
      <span style="width:44px"></span>
    </div>
    <div class="pad" style="gap:10px;padding-top:8px;padding-bottom:10px">
      <div class="field">
        <label for="lib-q">Search 870 exercises</label>
        <input id="lib-q" class="input" type="search" autocomplete="off" placeholder="Bench press, pull up, plank" value=${q} onInput=${(e) => setQ(e.target.value)} />
      </div>
      <div class="chips">
        <button type="button" class="chip" aria-pressed=${String(grp === '')} onClick=${() => setGrp('')}>All</button>
        ${GROUPS.map((g) => html`<button type="button" class="chip" aria-pressed=${String(grp === g)} onClick=${() => setGrp(g)}>${g}</button>`)}
      </div>
    </div>
    <div class="scroll">
      <div class="exlist" style="padding-top:4px">
        ${q.trim().length > 1 && html`<button type="button" class="exrow" onClick=${custom}>
          <${Pic} lib=${null} cls="s64" />
          <span class="grow stack" style="gap:2px"><span class="t">Add “${q.trim()}” as your own exercise</span><span class="small muted">No picture. You set the details after adding.</span></span>
          <span class="none muted"><${Icon} name="plus" /></span>
        </button>`}
        ${!lib && !failed && html`<p class="muted" style="padding:8px 4px">Loading the exercise library</p>`}
        ${failed && html`<div class="banner">The exercise library could not load. Connect to the internet and open this screen again, or add your own exercise by typing its name.</div>`}
        ${results.map((x) => html`<button type="button" class="exrow" key=${x.i} onClick=${() => fromLib(x)}>
          <${Pic} lib=${x.i} cls="s64" />
          <span class="grow stack" style="gap:2px"><span class="t">${x.n}</span><span class="small muted">${x.m || x.c}</span></span>
          <span class="none muted"><${Icon} name="plus" /></span>
        </button>`)}
        ${lib && !results.length && html`<p class="muted" style="padding:8px 4px">No exercise matches that. Try a shorter search.</p>`}
      </div>
    </div>
  </div>`;
}
