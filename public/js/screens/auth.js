import { html, useState, useEffect } from '/vendor/preact-htm.js';
import { api } from '../api.js';

export function Auth({ onSignedIn }) {
  const [mode, setMode] = useState('in');
  const [cfg, setCfg] = useState({ signup: 'open' });
  const [f, setF] = useState({ name: '', email: '', password: '', code: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', '/api/auth/config').then(setCfg).catch(() => {}); }, []);
  const set = (k) => (e) => setF(Object.assign({}, f, { [k]: e.target.value }));
  const up = mode === 'up';

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    setErr('');
    if (up && f.password.length < 8) { setErr('Use a password with at least 8 characters.'); return; }
    setBusy(true);
    try {
      const res = await api('POST', up ? '/api/auth/register' : '/api/auth/login', f);
      onSignedIn(res.user);
    } catch (ex) {
      setErr(ex.offline ? 'Could not reach Kilo. If the app was asleep it needs up to a minute to wake: try again.' : ex.message);
      setBusy(false);
    }
  }

  return html`<div class="screen flush">
    <div class="scroll">
      <div class="hero" style="padding-top:var(--safe-top)">
        <div class="sleeve" aria-hidden="true">
          <i style="width:18%;height:12px;background:#8E979E"></i>
          <i style="width:12px;height:44px;border-radius:3px;background:#C4CBD0"></i>
          <i style="width:34px;height:190px;border-radius:6px;background:#D5382B"></i>
          <i style="width:30px;height:190px;border-radius:6px;background:#1F56C3"></i>
          <i style="width:27px;height:170px;border-radius:6px;background:#F2B705"></i>
          <i style="width:24px;height:144px;border-radius:6px;background:#1E9456"></i>
          <i style="width:20px;height:106px;border-radius:5px;background:#F2F4F5"></i>
          <i style="width:16px;height:84px;border-radius:4px;background:#D5382B"></i>
          <i style="width:12px;height:66px;border-radius:4px;background:#AEB6BC"></i>
          <i style="width:14px;height:38px;border-radius:3px;background:#C4CBD0"></i>
          <i style="width:14%;height:26px;border-radius:0 4px 4px 0;background:#8E979E"></i>
        </div>
        <div class="word disp">Kilo</div>
      </div>
      <form class="pad" style="gap:16px;padding-top:26px" onSubmit=${submit}>
        <h1 style="font-size:22px;font-weight:700">${up ? 'Create your account' : 'Sign in to your training log'}</h1>
        ${err && html`<div class="banner" role="alert">${err}</div>`}
        ${up && html`<div class="field">
          <label for="k-name">Name</label>
          <input id="k-name" class="input" type="text" autocomplete="name" value=${f.name} onInput=${set('name')} />
        </div>`}
        <div class="field">
          <label for="k-email">Email</label>
          <input id="k-email" class="input" type="email" inputmode="email" autocomplete="username" autocapitalize="none" spellcheck="false" required placeholder="you@example.com" value=${f.email} onInput=${set('email')} />
        </div>
        <div class="field">
          <label for="k-pass">Password</label>
          <input id="k-pass" class="input" type="password" autocomplete=${up ? 'new-password' : 'current-password'} required placeholder=${up ? 'At least 8 characters' : ''} value=${f.password} onInput=${set('password')} />
        </div>
        ${up && cfg.signup === 'code' && html`<div class="field">
          <label for="k-code">Invite code</label>
          <input id="k-code" class="input" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" required value=${f.code} onInput=${set('code')} />
        </div>`}
        <button type="submit" class="btn ink" disabled=${busy}>${busy ? 'One moment' : up ? 'Create account' : 'Sign in'}</button>
        ${cfg.signup !== 'closed' && html`<button type="button" class="link" style="align-self:flex-start" onClick=${() => { setMode(up ? 'in' : 'up'); setErr(''); }}>
          ${up ? 'I already have an account' : 'Create an account'}
        </button>`}
        ${cfg.signup === 'closed' && html`<p class="small muted">New accounts are created by the owner of this app.</p>`}
      </form>
    </div>
  </div>`;
}
