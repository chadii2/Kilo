import { html } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import { Icon, Pic, nav } from '../ui.js';
import { colorOf, bestSet, setStr, suggest, num } from '../calc.js';
import { dayMeta, startDay } from '../helpers.js';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export function Today() {
  const act = model.active();
  const prog = model.program();
  const day = act ? prog.days.find((d) => d.id === act.dayId) || model.nextDay() : model.nextDay();
  const wk = model.weekView();
  const col = day ? colorOf(day.color) : colorOf('steel');
  const trainedToday = wk.days.some((d) => d.today && d.workout);

  const targets = [];
  if (day && !act) {
    for (const e of day.exercises) {
      if (e.warm) continue;
      const last = model.lastSets(e.key);
      if (!last.length) continue;
      const b = bestSet(last), goal = suggest(e, last)[Math.min(last.indexOf(b), e.sets - 1)] || suggest(e, last)[0];
      targets.push({ e, last: 'Last time ' + setStr(b.kg, b.reps), goal: setStr(goal.kg, goal.reps) });
      if (targets.length === 3) break;
    }
  }
  const extra = day ? day.exercises.length - 5 : 0;

  return html`<div class="pad">
    <h1 class="disp title">Today</h1>
    <div class="week">
      ${wk.days.map((d, i) => {
        const c = d.workout ? colorOf(d.workout.color) : null;
        return html`<div>
          <span>${LETTERS[i]}</span>
          <span class=${'cell' + (d.today && !d.workout ? ' today' : '')} style=${c ? 'background:' + c.bg + ';border-color:' + c.bg + ';color:' + c.on : ''}>
            ${d.workout ? String(d.workout.dayName).slice(0, 5) : d.today ? 'Now' : ''}
          </span>
        </div>`;
      })}
    </div>

    ${day ? html`<div class="plate" style=${'--accent:' + col.bg + ';--on:' + col.on}>
      <div class="row between" style="align-items:flex-start">
        <div class="grow">
          <div class="b" style="font-size:14px">${act ? 'In progress' : trainedToday ? 'Next up' : 'Today’s workout'}</div>
          <div class="disp name">${day.name}</div>
        </div>
        <button type="button" class="icon-btn open" aria-label="See every exercise in this workout" onClick=${() => nav('/day/' + day.id)}><${Icon} name="fwd" /></button>
      </div>
      <div style="font-weight:500">${dayMeta(day)}</div>
      ${day.exercises.length > 0 && html`<div class="thumbs">
        ${day.exercises.slice(0, 5).map((e) => html`<${Pic} lib=${e.lib} cls="s44" />`)}
        ${extra > 0 && html`<span class="more">+${extra}</span>`}
      </div>`}
      <button type="button" class="btn ink" disabled=${!day.exercises.length} onClick=${() => startDay(day.id)}>${act ? 'Resume workout' : 'Start workout'}</button>
    </div>` : html`<div class="empty">
      <span class="b">No training days yet</span>
      <span class="small muted">Add your first day in Program to start logging.</span>
      <a class="btn ink" style="margin-top:8px" href="#/program">Open Program</a>
    </div>`}

    ${day && !act && html`<div class="stack">
      <h2 class="h2">To beat today</h2>
      ${targets.length ? html`<div class="card list">
        ${targets.map((t) => html`<div class="line-row">
          <${Pic} lib=${t.e.lib} cls="s44" />
          <div class="grow">
            <div class="b">${t.e.name}</div>
            <div class="small muted">${t.last}</div>
          </div>
          <div class="disp goal">${t.goal}</div>
        </div>`)}
      </div>` : html`<div class="empty">
        <span class="b">Your first ${day.name} session sets the baseline</span>
        <span class="small muted">After it, the sets to beat show up here before every workout.</span>
      </div>`}
    </div>`}

    <div class="stack">
      <h2 class="h2">This week</h2>
      <div class="card stats3">
        <div><div class="disp n">${wk.sessions}</div><div class="small muted">${wk.sessions === 1 ? 'session' : 'sessions'}</div></div>
        <div><div class="disp n">${num(wk.volume)}</div><div class="small muted">kg lifted</div></div>
        <div><div class="disp n">${wk.records}</div><div class="small muted">${wk.records === 1 ? 'new record' : 'new records'}</div></div>
      </div>
    </div>
  </div>`;
}
