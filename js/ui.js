// Wiederverwendbare Oberflächenbausteine: Icons, Dialoge (Sheets), Hinweise (Toasts), Strichliste.

import { h, svg, clear } from './util.js';

/** Kurzes Vibrieren als Rückmeldung (Android; iOS ignoriert es). */
export function buzz(ms = 10) {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* nicht überall erlaubt */ }
}

// ------------------------------------------------------------------ Icons

const ICONS = {
  back: ['M15 5l-7 7 7 7'],
  chart: ['M6 20v-6', 'M12 20V5', 'M18 20v-10'],
  more: { circles: [[5, 12], [12, 12], [19, 12]] },
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'],
  upload: ['M12 16V5', 'M7 9l5-5 5 5', 'M5 20h14'],
  trash: ['M5 7h14', 'M10 7V4h4v3', 'M7 7l1 13h8l1-13'],
  edit: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  chevron: ['M6 9l6 6 6-6'],
  calendar: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  users: ['M9 11a3 3 0 100-6 3 3 0 000 6z', 'M3 20c0-3 3-5 6-5s6 2 6 5', 'M16 6a3 3 0 010 6', 'M18 15c2 .6 3 2.4 3 5'],
  warn: ['M12 3l10 18H2z', 'M12 10v5', 'M12 18v.01'],
  check: ['M5 12l5 5 9-10'],
  note: ['M4 5h16v11H9l-5 4z'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 010 12h-3'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
  bell: ['M6 17v-6a6 6 0 0112 0v6l2 2H4z', 'M10 21h4'],
  clipboard: ['M9 4h6v3H9z', 'M7 5.5H5v15h14v-15h-2', 'M9 14l2 2 4-4'],
  lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 018 0v3', 'M12 15v2'],
  backspace: ['M9 6h11v12H9l-6-6z', 'M12.5 9.5l5 5', 'M17.5 9.5l-5 5'],
  circle: ['M12 4a8 8 0 100 16 8 8 0 000-16z'],
  chevronRight: ['M9 6l6 6-6 6'],
  observe: ['M7 4v8', 'M3 8h8', 'M13 17h8', 'M5 20l14-16'],
  book: ['M6 4h11a1 1 0 011 1v15H7a1 1 0 01-1-1z', 'M6 18a1 1 0 011-1h11', 'M9 8h6', 'M9 11h4'],
  tasks: ['M4 6l2 2 3-4', 'M12 7h8', 'M4 15l2 2 3-4', 'M12 16h8'],
  star: ['M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z'],
  pin: ['M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z', 'M12 8a2 2 0 100 4 2 2 0 000-4z'],
  clock: ['M12 4a8 8 0 100 16 8 8 0 000-16z', 'M12 8v4l3 2'],
  repeat: ['M4 11V9a3 3 0 013-3h11', 'M15 3l3 3-3 3', 'M20 13v2a3 3 0 01-3 3H6', 'M9 21l-3-3 3-3'],
  chevronLeft: ['M15 6l-6 6 6 6'],
  today: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4', 'M12 13.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z'],
  settings: ['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M16 5v4', 'M8 15v4'],
  grades: ['M5 4h14v16H5z', 'M9 9h6', 'M9 13h6', 'M9 17h3'],
  eye: ['M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z', 'M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z'],
  keyhole: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 018 0v3', 'M12 14.2a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z'],
};

export function icon(name, size = 22) {
  const def = ICONS[name];
  const el = svg('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  });
  if (Array.isArray(def)) for (const d of def) el.append(svg('path', { d }));
  else for (const [cx, cy] of def.circles) el.append(svg('circle', { cx, cy, r: 1.6, fill: 'currentColor' }));
  el.classList.add('icon');
  return el;
}

// ------------------------------------------------------------------ Strichliste

const GROUP_W = 26;
const STROKE_X = [3, 8, 13, 18];
const TALLY_MAX = 10;

/** Zeichnet n Beobachtungen als Strichliste (je 5 = vier Striche + Querstrich). Ab 11 steht eine Zahl. */
export function tally(n, kind, { fresh = false } = {}) {
  const wrap = h('span', { class: `tally ${kind}`, 'aria-hidden': 'true' });
  if (n <= 0) return wrap;
  if (n > TALLY_MAX) {
    wrap.append(h('span', { class: 'tally-num' }, String(n)));
    return wrap;
  }
  const groups = Math.ceil(n / 5);
  const el = svg('svg', { width: groups * GROUP_W - 5, height: 20, viewBox: `0 0 ${groups * GROUP_W - 5} 20` });
  let left = n;
  let strokeIndex = 0;
  for (let g = 0; g < groups; g++) {
    const k = Math.min(5, left);
    left -= k;
    const x0 = g * GROUP_W;
    for (let i = 0; i < Math.min(k, 4); i++) {
      strokeIndex++;
      const isNew = fresh && strokeIndex === n;
      el.append(svg('line', { x1: x0 + STROKE_X[i], y1: 2, x2: x0 + STROKE_X[i], y2: 18, class: isNew ? 'new' : '' }));
    }
    if (k === 5) {
      strokeIndex++;
      el.append(svg('line', { x1: x0, y1: 14, x2: x0 + 21, y2: 6, class: fresh && strokeIndex === n ? 'new' : '' }));
    }
  }
  wrap.append(el);
  return wrap;
}

// ------------------------------------------------------------------ Dialoge (Sheets)

const stack = [];
let sheetCounter = 0;

function layer() {
  return document.getElementById('overlays');
}

/**
 * Öffnet einen Dialog. Auf dem Handy erscheint er von unten, auf dem Tablet als Fenster.
 * Rückgabe: { el, body, footer, close, setTitle }
 */
export function openSheet({ title, subtitle = '', size = '', onClose = null } = {}) {
  const prevFocus = document.activeElement;
  const id = `sheet-title-${++sheetCounter}`;
  const titleEl = h('h2', { id, class: 'sheet-title' }, title);
  const subEl = h('p', { class: 'sheet-sub' }, subtitle);
  subEl.hidden = !subtitle;
  const closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Schließen', onclick: () => api.close() }, icon('close'));
  const body = h('div', { class: 'sheet-body' });
  const footer = h('div', { class: 'sheet-footer' });
  footer.hidden = true;
  const sheet = h(
    'div',
    { class: `sheet ${size}`.trim(), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id, tabindex: '-1' },
    h('div', { class: 'sheet-head' }, h('div', { class: 'sheet-head-text' }, titleEl, subEl), closeBtn),
    body,
    footer,
  );
  const overlay = h('div', { class: 'overlay', onmousedown: (e) => { if (e.target === overlay) api.close(); } }, sheet);
  let closed = false;

  const api = {
    el: sheet,
    body,
    footer,
    setTitle(t) { titleEl.textContent = t; },
    setSubtitle(t) { subEl.textContent = t; subEl.hidden = !t; },
    /** Fußzeile mit Buttons füllen */
    setActions(...buttons) {
      clear(footer);
      footer.append(...buttons);
      footer.hidden = buttons.length === 0;
    },
    close(result) {
      if (closed) return;
      closed = true;
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      overlay.classList.add('leaving');
      const finish = () => {
        overlay.remove();
        if (!stack.length) document.body.classList.remove('has-overlay');
        if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
        if (onClose) onClose(result);
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
      else setTimeout(finish, 140);
    },
  };

  layer().append(overlay);
  document.body.classList.add('has-overlay');
  stack.push(api);
  sheet.focus({ preventScroll: true });
  return api;
}

export function closeAllOverlays() {
  for (const s of [...stack]) s.close();
}

export function hasOverlay() {
  return stack.length > 0;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) {
    e.preventDefault();
    stack[stack.length - 1].close();
  }
});

/** Bestätigungsdialog. Löst mit true/false auf. */
export function confirmDialog({ title, message, confirmLabel = 'OK', cancelLabel = 'Abbrechen', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    const sh = openSheet({ title, size: 'small', onClose: () => resolve(answer) });
    sh.body.append(...(Array.isArray(message) ? message : [message]).map((m) => (m instanceof Node ? m : h('p', { class: 'dialog-text' }, m))));
    sh.setActions(
      h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, cancelLabel),
      h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, type: 'button', onclick: () => { answer = true; sh.close(); } }, confirmLabel),
    );
  });
}

export function infoDialog({ title, message, buttonLabel = 'OK' }) {
  return new Promise((resolve) => {
    const sh = openSheet({ title, size: 'small', onClose: () => resolve() });
    sh.body.append(...(Array.isArray(message) ? message : [message]).map((m) => (m instanceof Node ? m : h('p', { class: 'dialog-text' }, m))));
    sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, buttonLabel));
  });
}

// ------------------------------------------------------------------ Toasts

let toastTimer = null;

export function toast(message, { action = '', onAction = null, kind = '', duration = 4500 } = {}) {
  const host = document.getElementById('toasts');
  clear(host);
  clearTimeout(toastTimer);
  const el = h('div', { class: `toast ${kind}${action ? ' timed' : ''}`.trim() }, h('span', { class: 'toast-text' }, message));
  el.style.setProperty('--ms', `${duration}ms`);
  if (action) {
    el.append(
      h('button', {
        class: 'toast-action',
        type: 'button',
        onclick: () => {
          clear(host);
          clearTimeout(toastTimer);
          if (onAction) onAction();
        },
      }, action),
    );
  }
  host.append(el);
  toastTimer = setTimeout(() => clear(host), duration);
  return el;
}

export function clearToast() {
  clearTimeout(toastTimer);
  const host = document.getElementById('toasts');
  if (host) clear(host);
}

// ------------------------------------------------------------------ Formularbausteine

export function field(label, input, hint = '') {
  const id = input.id || `f-${Math.random().toString(36).slice(2, 8)}`;
  input.id = id;
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint' }, hint) : null);
}

export function errorText(msg) {
  return h('p', { class: 'form-error', role: 'alert' }, msg);
}

/**
 * Prüffunktion für Neuzeichnungen: bleibt nur wahr, solange die Adresse (Route) dieselbe ist wie beim Aufruf.
 * Verhindert, dass eine verspätete Neuzeichnung (z. B. nach dem Schließen eines Fensters) die inzwischen
 * geöffnete andere Seite überschreibt.
 */
export function sameRoute() {
  const hash = location.hash;
  return () => location.hash === hash;
}
