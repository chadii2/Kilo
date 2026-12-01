import { html, render, useState, useEffect } from '/vendor/preact-htm.js';
import * as store from './store.js';
import * as model from './model.js';
import { api } from './api.js';
import { Icon, Overlays, useRev, useTick, nav, confirmSheet } from './ui.js';
import { colorOf, clock } from './calc.js';
import { localImageList } from './seed.js';
import { Auth } from './screens/auth.js';
import { Today } from './screens/today.js';
import { ProgramList, DayView, DayEdit, AddExercise } from './screens/program.js';
import { Exercise } from './screens/exercise.js';
import { Log } from './screens/log.js';
import { Summary } from './screens/summary.js';
import { Progress } from './screens/progress.js';
import { Profile } from './screens/profile.js';

const USER_KEY = 'kilo.user';
function cachedUser() { try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; } }

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  return { name: parts[0] || 'today', a: parts[1] || '', b: parts[2] || '' };
}
function useRoute() {
  const [route, setRoute] = useState(parseRoute());
  useEffect(() => {
    const on = () => setRoute(parseRoute());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

// Back to the first screen (after signing in or out), and tell the router about it.
function resetRoute() {
  if (!location.hash) return;
  history.replaceState(null, '', location.pathname);
  window.dispatchEvent(new Event('hashchange'));
}

const TABS = [['today', 'Today'], ['program', 'Program'], ['progress', 'Progress'], ['profile', 'Profile']];

function ResumeBar() {
  const act = model.active();
  useTick(1000, !!act);
  if (!act) return null;
  return html`<button type="button" class="resume" style=${'--dk:' + colorOf(act.color).dk} onClick=${() => nav('/log')}>
    <span>${act.dayName} in progress, ${clock((Date.now() - act.startedAt) / 1000)}</span><span>Resume</span>
  </button>`;
}

function Shell({ route, user, onSignOut }) {
  return html`<div class="screen">
    ${store.status.storageFull && html`<div class="banner" style="margin:8px 12px 0">This phone is out of storage space for Kilo. Sync, then free some space.</div>`}
    <div class="scroll" key=${route.name}>
      ${route.name === 'today' && html`<${Today} />`}
      ${route.name === 'program' && html`<${ProgramList} />`}
      ${route.name === 'progress' && html`<${Progress} tab=${route.a} />`}
      ${route.name === 'profile' && html`<${Profile} user=${user} onSignOut=${onSignOut} />`}
    </div>
    <${ResumeBar} />
    <nav class="nav" aria-label="Main">
      ${TABS.map(([k, label]) => html`<a href=${'#/' + k} aria-current=${route.name === k ? 'page' : null}><${Icon} name=${k} sw=${2} /><span>${label}</span></a>`)}
    </nav>
  </div>`;
}

function App() {
  const [user, setUser] = useState(cachedUser);
  const [phase, setPhase] = useState(user ? 'opening' : 'auth'); // auth | opening | ready | needsNet
  const route = useRoute();
  useRev();

  function signOutLocal() {
    localStorage.removeItem(USER_KEY);
    store.close();
    setUser(null);
    setPhase('auth');
    resetRoute();
  }
  async function signOut() {
    const pending = store.pendingCount();
    if (pending) {
      await store.sync();
      if (store.pendingCount()) {
        const ok = await confirmSheet({ title: 'Sign out with unsynced changes?', body: store.pendingCount() + ' changes are only on this phone. They stay here and sync the next time you sign in on this phone.', yes: 'Sign out', danger: true });
        if (!ok) return;
      }
    }
    try { await api('POST', '/api/auth/logout'); } catch (e) { /* offline: the cookie is cleared next time */ }
    signOutLocal();
  }

  // Open the local data first (works offline), then talk to the server.
  async function openFor(u, firstTime) {
    store.open(u.id);
    store.setAuthLostHandler(() => signOutLocal());
    if (!firstTime && store.status.pulled) { model.ensureDefaults(); setPhase('ready'); store.sync(); return; }
    setPhase('opening');
    await store.sync();
    if (!store.isOpen()) return;
    if (model.ensureDefaults()) setPhase('ready'); else setPhase('needsNet');
  }
  function onSignedIn(u) {
    localStorage.setItem(USER_KEY, JSON.stringify(u));
    setUser(u);
    resetRoute();
    openFor(u, true);
  }

  useEffect(() => {
    if (user) openFor(user, false);
    const wake = () => { if (!store.isOpen()) return; if (document.visibilityState === 'visible') store.sync(); else store.flushOnHide(); };
    const online = () => { if (store.isOpen()) store.sync(); };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', online);
    return () => { document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', online); };
  }, []);

  // Colour the phone's status bar to match the screen.
  const act = user && phase === 'ready' ? model.active() : null;
  const dark = phase !== 'ready' || route.name === 'log' || route.name === 'summary';
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) return;
    let c = dark ? '#171B1F' : '#ECEEEF';
    if (phase === 'ready' && route.name === 'day' && route.b !== 'edit') {
      const d = model.program().days.find((x) => x.id === route.a);
      if (d) c = colorOf(d.color).bg;
    }
    meta.setAttribute('content', c);
  });

  let body;
  if (phase === 'auth' || !user) body = html`<${Auth} onSignedIn=${onSignedIn} />`;
  else if (phase === 'opening') body = html`<div class="loading"><div class="disp word">Kilo</div><div class="muted" style="color:#A7B0B8">Getting your training log</div></div>`;
  else if (phase === 'needsNet') body = html`<div class="loading" style="padding:32px;text-align:center">
      <div class="disp word">Kilo</div>
      <div>Could not reach the server to load your account. If the app was asleep, it can take up to a minute to wake.</div>
      <button type="button" class="btn accent" style="--accent:#F2B705;--on:#171B1F;max-width:280px" onClick=${() => openFor(user, true)}>Try again</button>
      <button type="button" class="btn text" style="max-width:280px" onClick=${signOutLocal}>Sign out</button>
    </div>`;
  else if (route.name === 'day' && route.b === 'edit') body = html`<${DayEdit} id=${route.a} />`;
  else if (route.name === 'day') body = html`<${DayView} id=${route.a} />`;
  else if (route.name === 'add') body = html`<${AddExercise} dayId=${route.a} />`;
  else if (route.name === 'exercise') body = html`<${Exercise} exKey=${route.a} />`;
  else if (route.name === 'log') body = html`<${Log} />`;
  else if (route.name === 'summary') body = html`<${Summary} id=${route.a} fresh=${route.b === 'new'} />`;
  else {
    const name = TABS.some((t) => t[0] === route.name) ? route.name : 'today';
    body = html`<${Shell} route=${Object.assign({}, route, { name })} user=${user} onSignOut=${signOut} />`;
  }
  return html`${body}<${Overlays} />`;
}

render(html`<${App} />`, document.getElementById('app'));

// Offline support: cache the app shell, then quietly fetch the bundled exercise photos.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then(() => {
      if (!('caches' in window) || !navigator.onLine) return;
      setTimeout(async () => {
        try {
          const cache = await caches.open('kilo-img-v1');
          for (const url of localImageList()) {
            if (!(await cache.match(url))) await cache.add(url).catch(() => {});
          }
        } catch (e) { /* storage unavailable */ }
      }, 4000);
    }).catch(() => {});
  });
}
