import { html, useEffect, useRef } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import * as session from '../session.js';
import { Icon, Pic, Stepper, nav, replace, confirmSheet, useTick } from '../ui.js';
import { colorOf, clock, fmt, platesFor, PLATE_VIZ, targetLine } from '../calc.js';

// ---- sound and vibration when rest ends ----
let audio = null;
function primeAudio() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch (e) { /* no audio on this device */ }
}
function beep() {
  if (!audio) return;
  try {
    const t = audio.currentTime;
    [0, 0.28].forEach((d) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.35, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.22);
      o.connect(g); g.connect(audio.destination);
      o.start(t + d); o.stop(t + d + 0.25);
    });
  } catch (e) { /* ignore */ }
}
function restOver(st) {
  if (st.buzz && navigator.vibrate) { try { navigator.vibrate([220, 120, 220]); } catch (e) { /* ignore */ } }
  if (st.sound) beep();
}

// Keeps the screen awake while the session screen is open.
function useWakeLock(on) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return undefined;
    let lock = null, live = true;
    const get = async () => {
      try {
        if (document.visibilityState !== 'visible') return;
        lock = await navigator.wakeLock.request('screen');
        if (!live && lock) lock.release().catch(() => {});
      } catch (e) { /* denied or unsupported */ }
    };
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    get();
    document.addEventListener('visibilitychange', vis);
    return () => { live = false; document.removeEventListener('visibilitychange', vis); if (lock) lock.release().catch(() => {}); };
  }, [on]);
}

async function finishFlow(w) {
  let done = 0, open = 0;
  for (const e of w.exercises) if (!e.warm) for (const s of e.sets) { if (s.done) done++; else open++; }
  if (!done) {
    const ok = await confirmSheet({ title: 'Nothing logged yet', body: 'Discard this workout? It will not appear in your history.', yes: 'Discard workout', no: 'Keep going', danger: true });
    if (ok) { session.discard(); replace('/today'); }
    return;
  }
  if (open) {
    const ok = await confirmSheet({ title: 'Finish with ' + open + (open === 1 ? ' set' : ' sets') + ' not logged?', body: 'Only the sets you ticked are saved.', yes: 'Finish workout', no: 'Keep going' });
    if (!ok) return;
  }
  const saved = session.finish();
  if (saved) replace('/summary/' + saved.id + '/new');
}

async function discardFlow(w) {
  const ok = await confirmSheet({ title: 'Discard this ' + w.dayName + ' workout?', body: 'Everything logged in this session is deleted. This cannot be undone.', yes: 'Discard workout', no: 'Keep going', danger: true });
  if (ok) { session.discard(); replace('/today'); }
}

export function Log() {
  const w = model.active();
  const st = model.settings();
  useTick(500, !!w);
  useWakeLock(!!w && st.awake);
  const signalled = useRef(0);
  useEffect(() => { if (!w) replace('/today'); }, [!w]);
  useEffect(() => {
    if (!w || !w.restEndsAt || Date.now() < w.restEndsAt) return;
    if (signalled.current !== w.restEndsAt) {
      signalled.current = w.restEndsAt;
      if (Date.now() - w.restEndsAt < 5000) restOver(st);
    }
    session.restStop();
  });
  if (!w) return null;

  const col = colorOf(w.color);
  const idx = Math.min(w.exIdx, w.exercises.length - 1), e = w.exercises[idx];
  const sets = e.sets, sel = Math.min(w.sel, sets.length - 1), cur = sets[sel];
  const allDone = sets.every((s) => s.done);
  const lastIdx = w.exercises.length - 1;
  const restLeft = w.restEndsAt ? Math.max(0, Math.ceil((w.restEndsAt - Date.now()) / 1000)) : 0;
  const prAt = session.recordIndex(e);
  const [ga, gb] = session.groupOf(w, idx);
  const ssLine = ga === gb ? '' : idx < gb
    ? 'Superset: go straight to ' + w.exercises[idx + 1].name + ' after each set'
    : 'Superset with ' + w.exercises[ga].name + ': rest, then go back';

  // The next exercise that still has sets to do, looking forward first.
  let nextOpen = -1;
  for (let n = 1; n <= w.exercises.length; n++) {
    const j = (idx + n) % w.exercises.length;
    if (j !== idx && w.exercises[j].sets.some((s) => !s.done)) { nextOpen = j; break; }
  }

  let bar = null;
  if (e.kind === 'barbell' && !e.warm) {
    const r = platesFor(cur.kg, st.bar, st.plates);
    bar = {
      viz: r.list.map((p) => PLATE_VIZ[p]),
      line: cur.kg < st.bar ? 'Lighter than the bar' : r.list.length ? 'Each side: ' + r.list.map(fmt).join(' + ') : 'Empty bar',
      sub: r.rest > 0.01 && cur.kg >= st.bar ? fmt(r.rest * 2) + ' kg short with your plates' : 'on a ' + st.bar + ' kg bar'
    };
  }
  const step = e.step > 0 ? e.step : 2.5;
  const def = e.warm ? model.findExercise(e.key) : null;
  const warmSteps = def && def.ex.cues && def.ex.cues.length ? def.ex.cues
    : ['Get warm with a few easy minutes of cardio.', 'Move the joints you are about to train through their full range.', 'Start the first exercise with one or two light sets.'];
  const log = (fn) => () => { primeAudio(); fn(); };

  return html`<div class="screen dark" style=${'--accent:' + col.bg + ';--on:' + col.on + ';--dk:' + col.dk}>
    <div class="logtop">
      <button type="button" class="icon-btn" aria-label="Back to the exercise list" onClick=${() => nav('/day/' + w.dayId)}><${Icon} name="down" /></button>
      <div class="stack" style="gap:0;align-items:center">
        <div class="disp time" role="timer" aria-label="Session time">${clock((Date.now() - w.startedAt) / 1000)}</div>
        <div class="muted" style="font-size:12px">${w.dayName} session</div>
      </div>
      <button type="button" class="pill" onClick=${() => finishFlow(w)}>Finish</button>
    </div>
    <div class="segs" aria-hidden="true">
      ${w.exercises.map((x, i) => html`<i class=${x.sets.every((s) => s.done) ? 'done' : i === idx ? 'cur' : ''}></i>`)}
    </div>

    <div class="scroll">
      <div class="logbody">
        <div class="row" style="align-items:stretch">
          <button type="button" class="howbtn" aria-label=${'How to do ' + e.name} onClick=${() => nav('/exercise/' + encodeURIComponent(e.key))}>
            <${Pic} lib=${e.lib} k=${0} cls="log" />
            <${Pic} lib=${e.lib} k=${1} cls="log" />
          </button>
          <div class="grow stack between" style="align-items:flex-end;justify-content:space-between">
            <div class="small b muted">${idx + 1} of ${w.exercises.length}</div>
            <div class="row" style="gap:6px">
              <button type="button" class="icon-btn box" aria-label="Previous exercise" disabled=${idx === 0} onClick=${() => session.goto(idx - 1)}><${Icon} name="back" /></button>
              <button type="button" class="icon-btn box" aria-label="Next exercise" disabled=${idx === lastIdx} onClick=${() => session.goto(idx + 1)}><${Icon} name="fwd" /></button>
            </div>
          </div>
        </div>
        <div>
          <h1 class="disp exname">${e.name}</h1>
          <div class="muted" style="font-size:14px;margin-top:4px">${e.warm ? e.note || 'Warm-up' : targetLine({ sets: e.planned || sets.length, lo: e.lo, hi: e.hi, per: e.per, rest: e.rest }, true)}</div>
          ${ssLine && html`<div class="ssline">${ssLine}</div>`}
        </div>

        ${e.warm && html`<ol class="warm">${warmSteps.map((t) => html`<li>${t}</li>`)}</ol>`}

        ${bar && html`<div class="barcard">
          <div class="barbell" aria-hidden="true">
            <i class="end" style="border-radius:3px 0 0 3px"></i>
            ${bar.viz.slice().reverse().map((p) => html`<i style=${'width:' + p.w + 'px;height:' + p.h + 'px;background:' + p.c}></i>`)}
            <i class="collar"></i><i class="shaft"></i><i class="collar"></i>
            ${bar.viz.map((p) => html`<i style=${'width:' + p.w + 'px;height:' + p.h + 'px;background:' + p.c}></i>`)}
            <i class="end" style="border-radius:0 3px 3px 0"></i>
          </div>
          <div class="row between small"><span class="b">${bar.line}</span><span class="muted">${bar.sub}</span></div>
        </div>`}

        ${!e.warm && html`<div class="stack" style="gap:4px">
          <div class="sethead"><span>Set</span><span>Last time</span><span class="c">kg</span><span class="c">Reps</span><span></span></div>
          ${sets.map((s, i) => html`<div class=${'setrow' + (s.done ? ' done' : '') + (i === sel && !allDone ? ' on' : '')}>
            <button type="button" class="pick" aria-label=${'Set ' + (i + 1) + ', ' + fmt(s.kg) + ' kg, ' + s.reps + ' reps' + (s.done ? ', logged' : '')} onClick=${() => session.select(i)}>
              <span class="disp n">${i + 1}</span>
              <span class="last"><span>${e.last[i] ? fmt(e.last[i].kg) + ' × ' + e.last[i].reps : 'New'}</span>${i === prAt && html`<span class="prtag">PR</span>`}</span>
              <span class="disp v">${fmt(s.kg)}</span>
              <span class="disp v">${s.reps}</span>
            </button>
            <button type="button" class="check" aria-pressed=${String(!!s.done)} aria-label=${(s.done ? 'Undo set ' : 'Log set ') + (i + 1)} onClick=${log(() => session.toggle(i, st.autoRest))}><${Icon} name="check" sw=${3} /></button>
          </div>`)}
          <div class="row between">
            <button type="button" class="btn text" style="width:auto;padding:0 8px;font-size:14px" onClick=${() => session.addSet()}><${Icon} name="plus" size=${20} /> Add a set</button>
            ${sets.length > 1 && !cur.done && !allDone && html`<button type="button" class="btn text" style="width:auto;padding:0 8px;font-size:14px" onClick=${() => session.removeSet(sel)}>Remove set ${sel + 1}</button>`}
          </div>
        </div>`}
        <button type="button" class="btn text" style="color:#FF8A7A;margin-top:6px" onClick=${() => discardFlow(w)}>Discard workout</button>
      </div>
    </div>

    <div class="logpad">
      ${restLeft > 0 && html`<div class="rest">
        <div class="grow">
          <div class="row" style="align-items:baseline;gap:8px"><span class="disp t" role="timer" aria-label="Rest time left">${clock(restLeft)}</span><span class="small muted">rest</span></div>
          <div class="track"><i style=${'width:' + Math.min(100, Math.round((restLeft / (w.restTotal || restLeft)) * 100)) + '%'}></i></div>
        </div>
        <button type="button" class="pill" onClick=${() => session.restAdd(15)}>+15 s</button>
        <button type="button" class="pill" onClick=${() => session.restStop()}>Skip</button>
      </div>`}
      ${!e.warm && !allDone && html`
        <div class="two">
          <${Stepper} value=${cur.kg} unit="kg" step=${step} label="Weight in kg" downLabel=${'Take off ' + fmt(step) + ' kg'} upLabel=${'Add ' + fmt(step) + ' kg'} onChange=${(v) => session.setValue('kg', v)} />
          <${Stepper} value=${cur.reps} unit=${e.per || 'reps'} step=${1} decimal=${false} min=${1} label="Reps" downLabel="One rep fewer" upLabel="One more rep" onChange=${(v) => session.setValue('reps', v)} />
        </div>
        <button type="button" class="btn accent" onClick=${log(() => session.logSelected(st.autoRest))}>${cur.done ? 'Go to the next set' : 'Log set ' + (sel + 1)}</button>`}
      ${e.warm && !allDone && html`<button type="button" class="btn accent" onClick=${log(() => session.warmDone())}>Warm-up done</button>`}
      ${allDone && html`
        <div class="muted" style="font-size:14px">${e.warm ? 'Warm-up done.' : 'All ' + sets.length + ' sets logged.'}</div>
        ${nextOpen >= 0
          ? html`<button type="button" class="btn accent" onClick=${() => session.goto(nextOpen)}>Next: ${w.exercises[nextOpen].name}</button>`
          : html`<button type="button" class="btn accent" onClick=${() => finishFlow(w)}>Finish workout</button>`}`}
    </div>
  </div>`;
}
