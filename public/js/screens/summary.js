import { html, useEffect } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import * as session from '../session.js';
import * as store from '../store.js';
import { Icon, nav, back, replace, confirmSheet, toast } from '../ui.js';
import { colorOf, clock, num, setStr, bestSet, fmtDate } from '../calc.js';

export function Summary({ id, fresh }) {
  const w = model.workout(id);
  useEffect(() => { if (!w) replace('/today'); }, [!w]);
  if (!w) return null;
  if (w.status === 'active') { replace('/log'); return null; }
  const col = colorOf(w.color);
  const prs = model.recordsIn(w.id);
  const vol = model.workoutVolume(w), sets = model.workoutSets(w);

  // Compare with the previous session of the same day.
  const earlier = model.doneWorkouts().filter((x) => x.dayId === w.dayId && x.endedAt < w.endedAt);
  const prev = earlier[earlier.length - 1];
  let diffLine = fmtDate(w.endedAt, true);
  if (prev) {
    const d = vol - model.workoutVolume(prev);
    diffLine += ', ' + (Math.round(d) === 0 ? 'the same volume as' : d > 0 ? num(d) + ' kg more than' : num(-d) + ' kg less than') + ' your last ' + w.dayName + ' session';
  } else if (fresh) {
    diffLine += '. First ' + w.dayName + ' session logged: this is your baseline';
  }

  async function remove() {
    const ok = await confirmSheet({ title: 'Delete this workout?', body: 'It leaves your history, charts and records. This cannot be undone.', yes: 'Delete workout', danger: true });
    if (!ok) return;
    store.del('workout', w.id);
    toast('Workout deleted');
    back('/progress/history');
  }
  function keepLogging() {
    if (model.active()) { toast('Another workout is already in progress.'); return; }
    if (session.reopen(w.id)) replace('/log');
  }

  return html`<div class="screen dark" style=${'--accent:' + col.bg + ';--on:' + col.on + ';--dk:' + col.dk}>
    ${!fresh && html`<div class="topbar"><button type="button" class="icon-btn" aria-label="Back" onClick=${() => back('/progress/history')}><${Icon} name="back" /></button></div>`}
    <div class="scroll">
      <div class="pad" style=${'gap:22px;padding-top:' + (fresh ? 36 : 8) + 'px'}>
        <div>
          <h1 class="disp sumtitle">${w.dayName}${fresh ? ' done' : ''}</h1>
          <div class="muted" style="margin-top:8px">${diffLine}</div>
        </div>
        <div class="stats3" style="gap:10px">
          <div class="stat"><div class="disp n">${clock(model.workoutSeconds(w))}</div><div class="small muted">time</div></div>
          <div class="stat"><div class="disp n">${num(vol)}</div><div class="small muted">kg lifted</div></div>
          <div class="stat"><div class="disp n">${sets}</div><div class="small muted">${sets === 1 ? 'set' : 'sets'}</div></div>
        </div>
        <div class="stack">
          <h2 class="h2">New records</h2>
          ${prs.length ? html`<div class="card list">
            ${prs.map((p) => html`<div class="line-row">
              <div class="grow"><div class="b">${p.name}</div><div class="small muted">Was ${setStr(p.prev.kg, p.prev.reps)}</div></div>
              <div class="row none" style="gap:8px"><span class="disp" style="font-size:24px">${setStr(p.now.kg, p.now.reps)}</span><span class="prtag">PR</span></div>
            </div>`)}
          </div>` : html`<div class="card muted">${prev ? 'No records this time. Matching your last session still counts.' : 'Records start counting from your next session with these exercises.'}</div>`}
        </div>
        <div class="stack">
          <h2 class="h2">Exercises</h2>
          <div class="card list">
            ${w.exercises.filter((x) => !x.warm).map((x) => {
              const b = bestSet(x.sets);
              return html`<div class="line-row">
                <div class="grow"><div class="b">${x.name}</div><div class="small muted">${x.sets.length} of ${Math.max(x.planned || 0, x.sets.length)} sets</div></div>
                <span class="disp none" style="font-size:20px">${b ? setStr(b.kg, b.reps) : 'Skipped'}</span>
              </div>`;
            })}
          </div>
        </div>
        ${!fresh && html`<button type="button" class="btn text" style="color:#FF8A7A" onClick=${remove}>Delete this workout</button>`}
      </div>
    </div>
    ${fresh && html`<div class="cta">
      <button type="button" class="btn accent" onClick=${() => replace('/today')}>Done</button>
      <button type="button" class="btn text" onClick=${keepLogging}>Keep logging</button>
    </div>`}
  </div>`;
}
