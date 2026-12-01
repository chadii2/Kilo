import { html, useState } from '/vendor/preact-htm.js';
import * as model from '../model.js';
import * as store from '../store.js';
import { api } from '../api.js';
import { toast } from '../ui.js';
import { PLATES, PLATE_VIZ, fmt } from '../calc.js';
import { exportCsv, exportBackup, restoreBackup } from '../helpers.js';

function Password() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: '', next: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (f.next.length < 8) { setErr('Use a new password with at least 8 characters.'); return; }
    setBusy(true);
    try {
      await api('POST', '/api/auth/password', f);
      toast('Password changed');
      setOpen(false); setF({ current: '', next: '' });
    } catch (ex) { setErr(ex.message); }
    setBusy(false);
  }
  if (!open) return html`<button type="button" class="btn line" onClick=${() => setOpen(true)}>Change password</button>`;
  return html`<form class="card stack" style="gap:12px" onSubmit=${submit}>
    <h2 class="h2">Change password</h2>
    ${err && html`<div class="banner" role="alert">${err}</div>`}
    <div class="field"><label for="pw-cur">Current password</label><input id="pw-cur" class="input" type="password" autocomplete="current-password" required value=${f.current} onInput=${(e) => setF({ current: e.target.value, next: f.next })} /></div>
    <div class="field"><label for="pw-new">New password</label><input id="pw-new" class="input" type="password" autocomplete="new-password" required placeholder="At least 8 characters" value=${f.next} onInput=${(e) => setF({ current: f.current, next: e.target.value })} /></div>
    <button type="submit" class="btn ink" style="height:52px;font-size:16px" disabled=${busy}>${busy ? 'One moment' : 'Change password'}</button>
    <button type="button" class="btn text" onClick=${() => { setOpen(false); setErr(''); }}>Cancel</button>
    <p class="small muted">Other devices are signed out when you change it.</p>
  </form>`;
}

export function Profile({ user, onSignOut }) {
  const st = model.settings();
  const pending = store.pendingCount();
  const s = store.status;
  const syncLine = s.syncing ? 'Syncing now'
    : pending ? pending + (pending === 1 ? ' change is' : ' changes are') + ' saved on this phone and waiting to sync'
    : s.error ? 'Sync problem: ' + s.error
    : 'Everything is synced';
  const toggles = [
    ['autoRest', 'Start the rest timer after each set', 'Uses the rest time set for each exercise'],
    ['awake', 'Keep the screen on', 'So the phone does not lock between sets'],
    ['sound', 'Beep when rest ends', 'A short double beep'],
    ['buzz', 'Vibrate when rest ends', 'On phones that support it']
  ];
  const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;

  return html`<div class="pad" style="gap:14px">
    <h1 class="disp title">Profile</h1>
    <div class="card" style="padding:14px 16px">
      <div style="font-weight:700">${user.name || user.email}</div>
      <div class="small muted">${user.email}</div>
    </div>

    <h2 class="h2" style="margin-top:6px">Lifting setup</h2>
    <div class="card stack" style="gap:14px;padding:14px 16px">
      <div class="row between"><span class="b">Units</span><span class="muted">Kilograms</span></div>
      <div class="row between">
        <span class="b">Bar weight</span>
        <span class="seg inkon" style="grid-template-columns:repeat(3,auto);background:var(--chalk)">
          ${[20, 15, 10].map((b) => html`<button type="button" aria-pressed=${String(st.bar === b)} onClick=${() => model.saveSettings({ bar: b })}>${b} kg</button>`)}
        </span>
      </div>
      <div class="stack" style="gap:8px">
        <span class="b">Plates at your gym</span>
        <div class="row" style="gap:6px">
          ${PLATES.map((p) => {
            const on = st.plates[p] !== false, v = PLATE_VIZ[p];
            return html`<button type="button" aria-pressed=${String(on)} aria-label=${fmt(p) + ' kg plates'}
              style=${'flex:1;height:44px;padding:0;border-radius:22px;font-size:13px;font-weight:700;border:2px solid ' + (on ? (p === 5 ? '#9AA4AC' : v.c) : '#9AA4AC') + ';background:' + (on ? v.c : '#FFFFFF') + ';color:' + (on ? v.on : '#566068')}
              onClick=${() => model.saveSettings({ plates: Object.assign({}, st.plates, { [p]: !on }) })}>${fmt(p)}</button>`;
          })}
        </div>
        <span class="small muted">Used to work out what to load on each side of the bar.</span>
      </div>
    </div>

    <h2 class="h2" style="margin-top:6px">During a workout</h2>
    <div class="card list">
      ${toggles.map(([k, label, sub]) => html`<button type="button" class="line-row" style="min-height:60px;padding:10px 0" aria-pressed=${String(!!st[k])} onClick=${() => model.saveSettings({ [k]: !st[k] })}>
        <span class="stack" style="gap:1px"><span class="b">${label}</span><span class="small muted">${sub}</span></span>
        <span class="switch"></span>
      </button>`)}
    </div>

    <h2 class="h2" style="margin-top:6px">Your data</h2>
    <div class="card stack" style="gap:12px;padding:14px 16px">
      <div>
        <div class="b">${syncLine}</div>
        <div class="small muted">Kilo works offline. Sets are saved on your phone first and sync when you are back online.</div>
      </div>
      <button type="button" class="btn line" style="height:48px;font-size:15px" disabled=${s.syncing} onClick=${() => store.sync().then((ok) => toast(ok ? 'Synced' : 'Could not reach the server. Your changes are safe on this phone.'))}>Sync now</button>
      <button type="button" class="btn line" style="height:48px;font-size:15px" onClick=${exportCsv}>Export history as CSV</button>
      <button type="button" class="btn line" style="height:48px;font-size:15px" onClick=${() => exportBackup()}>Download a full backup</button>
      <label class="btn line" style="height:48px;font-size:15px;cursor:pointer">Restore from a backup
        <input type="file" accept="application/json,.json" style="position:absolute;width:1px;height:1px;opacity:0" onChange=${(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) restoreBackup(f); }} />
      </label>
      <div class="small muted">A backup holds your program, settings, every workout and weigh-in. Keep one somewhere safe.</div>
    </div>

    ${!standalone && html`<div class="card" style="padding:14px 16px">
      <div class="b">Put Kilo on your home screen</div>
      <div class="small muted" style="margin-top:2px">iPhone: tap Share, then Add to Home Screen. Android: open the browser menu, then Install app.</div>
    </div>`}

    <h2 class="h2" style="margin-top:6px">Account</h2>
    <${Password} />
    <button type="button" class="btn soft" onClick=${onSignOut}>Sign out</button>
    <p class="small muted" style="text-align:center">Kilo 1.0. Exercise photos and library: free-exercise-db (public domain).</p>
  </div>`;
}
