import { html, useState, useEffect, useRef } from '/vendor/preact-htm.js';
import * as store from './store.js';
import { imgUrl } from './seed.js';
import { chartPoints, fmt } from './calc.js';

const PATHS = {
  back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', down: 'M5 9l7 7 7-7', up: 'M5 15l7-7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5', plus: 'M12 5v14 M5 12h14', minus: 'M5 12h14', x: 'M6 6l12 12 M18 6L6 18',
  today: 'M4 7h16v13H4z M4 11h16 M8 4v4 M16 4v4',
  program: 'M3 9v6 M6 6v12 M6 12h12 M18 6v12 M21 9v6',
  progress: 'M4 20h16 M4 16l5-5 4 3 7-8',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 20c1.2-3.2 3.8-5 7-5s5.8 1.8 7 5',
  edit: 'M4 20h4l10-10-4-4L4 16z M13 7l4 4',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4'
};
export function Icon({ name, size = 24, sw = 2.25 }) {
  return html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${sw} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:block;flex:none"><path d=${PATHS[name]} /></svg>`;
}

// Navigation is hash based so the phone's back button and swipe-back work.
export const nav = (path) => { location.hash = '#' + path; };
export const replace = (path) => { location.replace('#' + path); };
export function back(fallback = '/today') { if (history.length > 1) history.back(); else nav(fallback); }

export function useRev() {
  const [, set] = useState(0);
  useEffect(() => store.subscribe((r) => set(r)), []);
}
// Re-render on a timer (clocks and countdowns).
export function useTick(ms, on = true) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

// An exercise photo: k = 0 start position, 1 finish position. Falls back to a dumbbell mark.
export function Pic({ lib, k = 1, cls = 's64', alt = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [lib, k]);
  const src = imgUrl(lib, k);
  return html`<span class=${'pic ' + cls}>
    ${src && !failed
      ? html`<img src=${src} alt=${alt} loading="lazy" decoding="async" onError=${() => setFailed(true)} />`
      : html`<span class="ph" role=${alt ? 'img' : null} aria-label=${alt || null}><${Icon} name="program" size=${cls === 'wide' ? 40 : 24} /></span>`}
  </span>`;
}

// A number you can type into. Commits when you leave the field or press Enter.
export function NumInput({ value, onCommit, cls = '', decimal = true, label, min = 0, max = 9999 }) {
  const [text, setText] = useState(null);
  const ref = useRef(null);
  const commit = () => {
    if (text === null) return;
    const n = parseFloat(String(text).replace(',', '.'));
    setText(null);
    if (Number.isFinite(n)) onCommit(Math.max(min, Math.min(max, decimal ? n : Math.round(n))));
  };
  return html`<input ref=${ref} class=${cls} type="text" inputmode=${decimal ? 'decimal' : 'numeric'} autocomplete="off" aria-label=${label}
    value=${text === null ? fmt(value) : text}
    onFocus=${(e) => { setText(fmt(value)); const el = e.target; setTimeout(() => { try { el.select(); } catch (err) { /* not focusable any more */ } }, 0); }}
    onInput=${(e) => setText(e.target.value)}
    onBlur=${commit}
    onKeyDown=${(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }} />`;
}

export function Stepper({ value, unit, step = 1, decimal = true, onChange, downLabel, upLabel, label, min = 0 }) {
  return html`<div class="stepper">
    <button type="button" aria-label=${downLabel} onClick=${() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}><${Icon} name="minus" /></button>
    <div class="val">
      <${NumInput} value=${value} decimal=${decimal} label=${label} min=${min} onCommit=${onChange} />
      <span class="unit">${unit}</span>
    </div>
    <button type="button" aria-label=${upLabel} onClick=${() => onChange(Math.round((value + step) * 100) / 100)}><${Icon} name="plus" /></button>
  </div>`;
}

export function LineChart({ vals, h = 130, dot = '#FFFFFF', label }) {
  const w = 318, c = chartPoints(vals, w, h);
  return html`<svg class="chart" viewBox=${'0 0 ' + w + ' ' + h} role="img" aria-label=${label}>
    <line x1="0" y1="10" x2=${w} y2="10" stroke="#E4E8EA" />
    <line x1="0" y1=${h / 2} x2=${w} y2=${h / 2} stroke="#E4E8EA" />
    <line x1="0" y1=${h - 10} x2=${w} y2=${h - 10} stroke="#E4E8EA" />
    ${vals.length > 1 && html`<polyline points=${c.pts} fill="none" stroke="#171B1F" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />`}
    ${vals.length > 0 && html`<circle cx=${c.x} cy=${c.y} r="6" fill=${dot} stroke="#171B1F" stroke-width="3" />`}
  </svg>`;
}

// ----- confirm sheet and toast: one host for the whole app -----
let hostSet = null;
let pending = null;
export function confirmSheet({ title, body, yes = 'Yes', no = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    pending = resolve;
    if (hostSet) hostSet({ title, body, yes, no, danger });
    else resolve(window.confirm(title));
  });
}
let toastSet = null;
let toastTimer = null;
export function toast(text) {
  if (!toastSet) return;
  toastSet(text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastSet(''), 2600);
}
export function Overlays() {
  const [ask, setAsk] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { hostSet = setAsk; toastSet = setMsg; return () => { hostSet = null; toastSet = null; }; }, []);
  const answer = (v) => { setAsk(null); const r = pending; pending = null; if (r) r(v); };
  return html`
    ${ask && html`<div class="veil" onClick=${(e) => { if (e.target === e.currentTarget) answer(false); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-label=${ask.title}>
        <h2 class="h2" style="font-size:19px">${ask.title}</h2>
        ${ask.body && html`<p class="muted">${ask.body}</p>`}
        <button type="button" class=${'btn ink'} style=${ask.danger ? 'background:var(--danger)' : ''} onClick=${() => answer(true)}>${ask.yes}</button>
        <button type="button" class="btn text" onClick=${() => answer(false)}>${ask.no}</button>
      </div>
    </div>`}
    ${msg && html`<div class="toast" role="status">${msg}</div>`}
  `;
}

export function BackBar({ onBack, children, dark }) {
  return html`<div class="topbar">
    <button type="button" class="icon-btn" aria-label="Back" onClick=${onBack || (() => back())}><${Icon} name="back" /></button>
    ${children}
  </div>`;
}
