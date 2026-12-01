import { html, useState, useEffect } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import { Icon, Pic, LineChart, back } from '../ui.js';
import { colorOf, setStr, targetLine, shortDate } from '../calc.js';
import { loadLibrary } from '../helpers.js';

export function Exercise({ exKey }) {
  const found = model.findExercise(exKey);
  const [steps, setSteps] = useState(null);
  const lib = found && found.ex.lib;
  const own = found && found.ex.cues && found.ex.cues.length ? found.ex.cues : null;
  useEffect(() => {
    setSteps(null);
    if (own || !lib) return;
    let live = true;
    loadLibrary().then((all) => { const hit = all.find((x) => x.i === lib); if (live && hit) setSteps(hit.h); }).catch(() => {});
    return () => { live = false; };
  }, [exKey]);

  if (!found) {
    return html`<div class="screen">
      <div class="topbar"><button type="button" class="icon-btn" aria-label="Back" onClick=${() => back()}><${Icon} name="back" /></button></div>
      <div class="pad"><div class="empty"><span class="b">This exercise is no longer in your program</span></div></div>
    </div>`;
  }
  const e = found.ex, hist = model.history(exKey), best = model.bestEver(exKey);
  const recent = hist.slice(-12), last = hist[hist.length - 1];
  const how = own || steps;
  const dot = found.day ? colorOf(found.day.color).bg : '#FFFFFF';
  const weighted = best && best.kg > 0;

  return html`<div class="screen">
    <div class="topbar"><button type="button" class="icon-btn" aria-label="Back" onClick=${() => back()}><${Icon} name="back" /></button></div>
    <div class="scroll">
      <div class="pad" style="gap:18px;padding-top:4px">
        <div>
          <h1 class="disp" style="font-size:42px">${e.name}</h1>
          <div class="muted" style="margin-top:6px">${e.warm ? e.note || 'Warm-up' : [e.grp, targetLine(e, true)].filter(Boolean).join(', ')}</div>
        </div>
        ${e.lib && html`<div class="two" style="gap:8px">
          <figure class="stack" style="gap:6px"><${Pic} lib=${e.lib} k=${0} cls="wide" alt=${e.name + ', start position'} /><figcaption class="small b muted">Start</figcaption></figure>
          <figure class="stack" style="gap:6px"><${Pic} lib=${e.lib} k=${1} cls="wide" alt=${e.name + ', finish position'} /><figcaption class="small b muted">Finish</figcaption></figure>
        </div>`}
        ${how && how.length > 0 && html`<div>
          <h2 class="h2">How to do it</h2>
          <ol class="steps" style="margin-top:8px">${how.map((t) => html`<li>${t}</li>`)}</ol>
        </div>`}
        ${!e.warm && (hist.length ? html`
          <div class="card">
            <div class="row between" style="align-items:flex-end">
              <div>
                <div class="small muted">${weighted ? 'Estimated 1-rep max' : 'Best set'}</div>
                <div class="disp" style="font-size:44px">${weighted ? Math.round(Math.max(...hist.map((h) => h.e1))) + ' kg' : best.reps + ' reps'}</div>
              </div>
              ${weighted && html`<div style="text-align:right;padding-bottom:4px"><div class="small muted">Best set</div><div style="font-weight:700">${setStr(best.kg, best.reps)}</div></div>`}
            </div>
            <${LineChart} vals=${recent.map((h) => (weighted ? h.e1 : h.best.reps))} h=${120} dot=${dot}
              label=${e.name + ' over your last ' + recent.length + ' sessions'} />
            <div class="axis"><span>${shortDate(recent[0].at)}</span><span>${recent.length > 1 ? shortDate(recent[recent.length - 1].at) : ''}</span></div>
          </div>
          <div class="stack">
            <div class="row between" style="align-items:baseline"><h2 class="h2">Last session</h2><span class="small muted">${shortDate(last.at)}</span></div>
            <div class="card list">
              ${last.sets.map((s, i) => html`<div class="line-row"><span class="muted">Set ${i + 1}</span><span class="disp" style="font-size:22px">${setStr(s.kg, s.reps)}</span></div>`)}
            </div>
          </div>` : html`<div class="empty">
            <span class="b">No sets logged yet</span>
            <span class="small muted">Your chart and best sets appear here after your first session with this exercise.</span>
          </div>`)}
      </div>
    </div>
  </div>`;
}
