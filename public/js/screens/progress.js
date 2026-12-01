import { html, useState } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { Icon, LineChart, Stepper, nav, confirmSheet, toast } from '../ui.js';
import { colorOf, setStr, num, fmt, shortDate, fmtDate, clock, GROUPS, uid, e1rm } from '../calc.js';

const TABS = [['strength', 'Strength'], ['volume', 'Volume'], ['body', 'Body'], ['history', 'History']];

function Strength() {
  const lifts = model.trainedExercises();
  const [pick, setPick] = useState(null);
  if (!lifts.length) {
    return html`<div class="empty"><span class="b">No lifts logged yet</span><span class="small muted">Finish a workout and your strength charts start here, one for every exercise.</span></div>`;
  }
  const cur = lifts.find((l) => l.key === pick) || lifts.find((l) => l.best.kg > 0) || lifts[0];
  const hist = model.history(cur.key).slice(-12);
  const weighted = cur.best.kg > 0;
  const vals = hist.map((h) => (weighted ? h.e1 : h.best.reps));
  const top = Math.max(...model.history(cur.key).map((h) => (weighted ? h.e1 : h.best.reps)));
  const gain = Math.round(vals[vals.length - 1]) - Math.round(vals[0]);
  const found = model.findExercise(cur.key);
  const dot = found && found.day ? colorOf(found.day.color).bg : '#FFFFFF';
  const unit = weighted ? ' kg' : ' reps';
  return html`
    <div class="chips">
      ${lifts.slice(0, 30).map((l) => html`<button type="button" class="chip" aria-pressed=${String(l.key === cur.key)} onClick=${() => setPick(l.key)}>${l.name}</button>`)}
    </div>
    <div class="card">
      <div class="row between" style="align-items:flex-end">
        <div>
          <div class="small muted">${weighted ? 'Estimated 1-rep max' : 'Best set'}</div>
          <div class="disp big">${Math.round(top)}${unit}</div>
        </div>
        ${hist.length > 1 && html`<div class="gain" style=${gain < 0 ? 'color:var(--ink)' : ''}>${(gain >= 0 ? '+' : '−') + Math.abs(gain) + unit} over ${hist.length} sessions</div>`}
      </div>
      <${LineChart} vals=${vals} dot=${dot} label=${cur.name + ' over your last ' + hist.length + ' sessions'} />
      <div class="axis"><span>${shortDate(hist[0].at)}</span><span>${hist.length > 1 ? shortDate(hist[hist.length - 1].at) : ''}</span></div>
    </div>
    <div class="stack">
      <h2 class="h2">Best sets</h2>
      <div class="card list">
        ${lifts.slice(0, 30).map((l) => html`<button type="button" class="line-row" onClick=${() => nav('/exercise/' + encodeURIComponent(l.key))}>
          <span class="b">${l.name}</span>
          <span class="disp none" style="font-size:22px">${setStr(l.best.kg, l.best.reps)}</span>
        </button>`)}
      </div>
    </div>`;
}

function Volume() {
  const weeks = model.weeklyVolumes(8), mx = Math.max(1, ...weeks.map((w) => w.volume));
  const grp = model.groupSetsThisWeek(), gMax = Math.max(12, ...Object.values(grp));
  const cal = model.calendar(5);
  const prog = model.program();
  const seen = new Map();
  for (const c of cal) if (c.workout) seen.set(c.workout.dayName, colorOf(c.workout.color).bg);
  for (const d of prog.days) if (!seen.has(d.name)) seen.set(d.name, colorOf(d.color).bg);
  return html`
    <div class="card">
      <div class="small muted">Lifted so far this week</div>
      <div class="disp big">${num(weeks[7].volume)} kg</div>
      <div class="small muted" style="margin-top:2px">Last week: ${num(weeks[6].volume)} kg</div>
      <div class="bars" role="img" aria-label=${'Weekly volume for the last 8 weeks: ' + weeks.map((w) => num(w.volume) + ' kg').join(', ')}>
        ${weeks.map((w, i) => html`<i class=${i === 7 ? 'now' : ''} style=${'height:' + Math.round((w.volume / mx) * 108) + 'px'}></i>`)}
      </div>
      <div class="axis"><span>Week of ${shortDate(weeks[0].start)}</span><span>This week</span></div>
    </div>
    <div class="card stack">
      <h2 class="h2">Sets per muscle group this week</h2>
      ${GROUPS.map((g) => html`<div class="grp">
        <span>${g}</span>
        <span class="track"><i style=${'width:' + Math.round(((grp[g] || 0) / gMax) * 100) + '%'}></i></span>
        <span class="disp" style="font-size:20px;text-align:right">${grp[g] || 0}</span>
      </div>`)}
    </div>
    <div class="card stack">
      <h2 class="h2">Last 5 weeks</h2>
      <div class="cal head"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
      <div class="cal" role="img" aria-label=${'Training days in the last 5 weeks: ' + cal.filter((c) => c.workout).length}>
        ${cal.map((c) => html`<i class=${c.workout ? '' : c.today ? 'today' : c.future ? 'future' : ''} style=${c.workout ? 'background:' + colorOf(c.workout.color).bg : ''}></i>`)}
      </div>
      <div class="legend">
        ${Array.from(seen.entries()).map(([name, bg]) => html`<span><i style=${'background:' + bg}></i>${name}</span>`)}
        <span><i style="background:#DDE1E4"></i>Rest</span>
      </div>
    </div>`;
}

function Body() {
  const list = model.weighIns();
  const last = list[list.length - 1];
  const [next, setNext] = useState(null);
  const value = next === null ? (last ? last.kg : 75) : next;
  const recent = list.slice(-12);
  const diff = recent.length > 1 ? Math.round((recent[recent.length - 1].kg - recent[0].kg) * 10) / 10 : 0;
  function save() {
    const id = uid();
    store.put('bodyweight', id, { id, at: Date.now(), kg: value });
    setNext(null);
    toast('Weigh-in saved');
  }
  async function remove(b) {
    const ok = await confirmSheet({ title: 'Delete this weigh-in?', body: fmt(b.kg) + ' kg on ' + fmtDate(b.at), yes: 'Delete', danger: true });
    if (ok) store.del('bodyweight', b.id);
  }
  return html`
    ${last ? html`<div class="card">
      <div class="row between" style="align-items:flex-end">
        <div><div class="small muted">Body weight</div><div class="disp big">${fmt(last.kg)} kg</div></div>
        ${recent.length > 1 && html`<div class="gain" style="color:var(--ink)">${(diff > 0 ? '+' : diff < 0 ? '−' : '') + fmt(Math.abs(diff))} kg over ${recent.length} weigh-ins</div>`}
      </div>
      <${LineChart} vals=${recent.map((b) => b.kg)} label=${'Body weight over your last ' + recent.length + ' weigh-ins'} />
      <div class="axis"><span>${shortDate(recent[0].at)}</span><span>${recent.length > 1 ? shortDate(recent[recent.length - 1].at) : ''}</span></div>
    </div>` : html`<div class="empty"><span class="b">No weigh-ins yet</span><span class="small muted">Add one below to start your body weight chart.</span></div>`}
    <div class="card stack" style="gap:12px">
      <h2 class="h2">Add a weigh-in</h2>
      <${Stepper} value=${value} unit="kg" step=${0.1} label="Body weight in kg" downLabel="Take off 0.1 kg" upLabel="Add 0.1 kg" onChange=${(v) => setNext(Math.max(20, Math.min(400, Math.round(v * 10) / 10)))} />
      <button type="button" class="btn ink" style="height:52px;font-size:16px" onClick=${save}>Save weigh-in</button>
    </div>
    ${list.length > 0 && html`<div class="stack">
      <h2 class="h2">Recent weigh-ins</h2>
      <div class="card list">
        ${list.slice(-8).reverse().map((b) => html`<div class="line-row" style="padding:6px 0">
          <span class="muted">${fmtDate(b.at)}</span>
          <span class="row" style="gap:4px"><span class="disp" style="font-size:22px">${fmt(b.kg)} kg</span>
          <button type="button" class="icon-btn" aria-label=${'Delete weigh-in of ' + fmtDate(b.at)} onClick=${() => remove(b)}><${Icon} name="trash" size=${20} /></button></span>
        </div>`)}
      </div>
    </div>`}`;
}

function History() {
  const list = model.doneWorkouts().slice().reverse();
  if (!list.length) return html`<div class="empty"><span class="b">No workouts yet</span><span class="small muted">Every session you finish is listed here, newest first.</span></div>`;
  return html`<div class="card list">
    ${list.slice(0, 100).map((w) => {
      const prs = model.recordsIn(w.id).length;
      return html`<button type="button" class="line-row" onClick=${() => nav('/summary/' + w.id)}>
        <span class="row grow" style="gap:10px">
          <span class="none" style=${'width:12px;height:36px;border-radius:4px;background:' + colorOf(w.color).bg}></span>
          <span class="grow stack" style="gap:1px">
            <span class="b">${w.dayName}${prs ? html` <span class="prtag" style="margin-left:4px">${prs} PR</span>` : ''}</span>
            <span class="small muted">${fmtDate(w.endedAt)}, ${clock(model.workoutSeconds(w))}, ${model.workoutSets(w)} sets</span>
          </span>
        </span>
        <span class="disp none" style="font-size:20px">${num(model.workoutVolume(w))} kg</span>
      </button>`;
    })}
  </div>`;
}

export function Progress({ tab }) {
  const cur = TABS.some((t) => t[0] === tab) ? tab : 'strength';
  return html`<div class="pad" style="gap:14px">
    <h1 class="disp title">Progress</h1>
    <div class="seg" style="grid-template-columns:repeat(4,minmax(0,1fr))">
      ${TABS.map(([k, label]) => html`<button type="button" aria-pressed=${String(cur === k)} style="padding:0;font-size:14px" onClick=${() => location.replace('#/progress/' + k)}>${label}</button>`)}
    </div>
    ${cur === 'strength' && html`<${Strength} />`}
    ${cur === 'volume' && html`<${Volume} />`}
    ${cur === 'body' && html`<${Body} />`}
    ${cur === 'history' && html`<${History} />`}
  </div>`;
}
