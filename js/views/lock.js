// Sperrbildschirm und Einstellungen für den Zahlencode.

import { h, clear } from '../util.js';
import { icon, openSheet, field, errorText, toast } from '../ui.js';
import {
  isLockEnabled, lockLength, isValidCode, MIN_LEN, MAX_LEN, verifyCode, setCode, removeCode, pendingWait, wipeEverything,
  AUTO_LOCK_MS,
} from '../lock.js';

const GUARDED = ['app', 'overlays', 'toasts'];
let lockEl = null;
let pending = null;

function setGuarded(on) {
  for (const id of GUARDED) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (on) {
      el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', 'true');
    } else {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
    }
  }
}

export const isLocked = () => !!lockEl;

/** Zeigt den Sperrbildschirm und wartet, bis der richtige Code eingegeben wurde. */
export function showLock() {
  if (pending) return pending;
  pending = new Promise((resolve) => {
    const len = lockLength();
    let digits = '';
    let busy = false;
    let timer = null;

    const dots = h('div', { class: 'lock-dots', 'aria-hidden': 'true' });
    const status = h('p', { class: 'lock-status', role: 'status', 'aria-live': 'polite' }, 'Gib deinen Code ein.');
    const pad = h('div', { class: 'lock-pad', role: 'group', 'aria-label': 'Zifferntasten' });
    const main = h('div', { class: 'lock-main' });
    const card = h('div', { class: 'lock-card' }, main);
    lockEl = h('div', { id: 'lock', class: 'lock', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lehrertasche ist gesperrt', tabindex: '-1' }, card);

    function paintDots() {
      clear(dots);
      for (let i = 0; i < len; i++) dots.append(h('span', { class: `lock-dot${i < digits.length ? ' on' : ''}` }));
    }

    function setBusy(v) {
      busy = v;
      for (const b of pad.querySelectorAll('button')) b.disabled = v;
    }

    function countdown(seconds) {
      clearInterval(timer);
      let left = seconds;
      setBusy(true);
      const tick = () => {
        if (left <= 0) {
          clearInterval(timer);
          status.textContent = 'Gib deinen Code ein.';
          status.classList.remove('bad');
          setBusy(false);
          return;
        }
        status.textContent = `Zu viele Fehlversuche. Bitte warte ${left} ${left === 1 ? 'Sekunde' : 'Sekunden'}.`;
        status.classList.add('bad');
        left -= 1;
      };
      tick();
      timer = setInterval(tick, 1000);
    }

    async function submit() {
      if (busy || digits.length !== len) return;
      setBusy(true);
      let res;
      try {
        res = await verifyCode(digits);
      } catch (e) {
        status.textContent = e.message;
        status.classList.add('bad');
        digits = '';
        paintDots();
        setBusy(false);
        return;
      }
      if (res.ok) {
        clearInterval(timer);
        document.removeEventListener('keydown', onKey, true);
        lockEl.remove();
        lockEl = null;
        pending = null;
        setGuarded(false);
        resolve();
        return;
      }
      digits = '';
      paintDots();
      lockEl.classList.remove('shake');
      void lockEl.offsetWidth; // Animation neu starten
      lockEl.classList.add('shake');
      if (res.wait > 0) {
        countdown(res.wait);
        return;
      }
      status.textContent = res.left <= 2 ? `Falscher Code. Noch ${res.left} ${res.left === 1 ? 'Versuch' : 'Versuche'}, danach gibt es eine Wartezeit.` : 'Falscher Code.';
      status.classList.add('bad');
      setBusy(false);
    }

    function press(d) {
      if (busy || digits.length >= len) return;
      digits += d;
      status.classList.remove('bad');
      if (digits.length === 1) status.textContent = 'Gib deinen Code ein.';
      paintDots();
      if (digits.length === len) submit();
    }

    function back() {
      if (busy) return;
      digits = digits.slice(0, -1);
      paintDots();
    }

    function onKey(e) {
      if (!lockEl || main.dataset.view !== 'pad') return;
      if (/^\d$/.test(e.key)) { e.preventDefault(); press(e.key); }
      else if (e.key === 'Backspace') { e.preventDefault(); back(); }
    }
    document.addEventListener('keydown', onKey, true);

    const key = (label, onclick, extra = {}) => h('button', { class: 'lock-key', type: 'button', onclick, ...extra }, label);
    for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) pad.append(key(d, () => press(d), { 'aria-label': d }));
    pad.append(h('span', { class: 'lock-key-gap' }), key('0', () => press('0'), { 'aria-label': '0' }), key(icon('backspace', 26), back, { 'aria-label': 'Letzte Ziffer löschen', class: 'lock-key util' }));

    function showPad() {
      main.dataset.view = 'pad';
      clear(main);
      main.append(
        h('img', { class: 'lock-logo', src: 'icons/icon-192.png', alt: '', width: 72, height: 72 }),
        h('h1', { class: 'lock-title' }, 'Lehrertasche'),
        status,
        dots,
        pad,
        h('button', { class: 'link', type: 'button', onclick: showForgot }, 'Code vergessen?'),
      );
      paintDots();
    }

    function showForgot() {
      main.dataset.view = 'forgot';
      clear(main);
      const word = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, 'aria-label': 'Zur Bestätigung LÖSCHEN eintippen' });
      const err = h('div');
      const wipe = h('button', { class: 'btn danger block', type: 'button', disabled: true }, icon('trash', 18), 'Alle Daten löschen');
      word.addEventListener('input', () => { wipe.disabled = word.value.trim().toLocaleUpperCase('de') !== 'LÖSCHEN'; });
      wipe.addEventListener('click', async () => {
        wipe.disabled = true;
        try {
          await wipeEverything();
          location.hash = '#/';
          location.reload();
        } catch (e) {
          err.replaceChildren(errorText(`Löschen fehlgeschlagen: ${e.message}`));
          wipe.disabled = false;
        }
      });
      main.append(
        h('h1', { class: 'lock-title' }, 'Code vergessen'),
        h('p', { class: 'dialog-text' }, 'Der Code lässt sich nicht zurücksetzen. Du kannst die App nur leeren. Dabei werden alle Klassen, Beobachtungen und Abgabelisten auf diesem Gerät gelöscht. Danach kannst du eine Sicherungsdatei einspielen, falls du eine erstellt hast.'),
        h('div', { class: 'field lock-field' }, h('label', { for: 'lock-word' }, 'Tippe zur Bestätigung LÖSCHEN ein'), Object.assign(word, { id: 'lock-word' })),
        err,
        wipe,
        h('button', { class: 'btn block', type: 'button', onclick: showPad }, 'Zurück zur Code-Eingabe'),
      );
    }

    showPad();
    setGuarded(true);
    document.body.append(lockEl);
    lockEl.focus({ preventScroll: true });
    pendingWait().then((w) => { if (w > 0) countdown(w); }).catch(() => {});
  });
  return pending;
}

// ---------------------------------------------------------------- Einstellungen

/** Dialog "Code-Schutz": einrichten, ändern, entfernen, sofort sperren. onChanged() nach jeder Änderung. */
export function openLockSheet({ onChanged = () => {}, onLockNow = () => {} } = {}) {
  const sh = openSheet({ title: 'Code-Schutz' });
  const body = sh.body;

  const codeInput = (label, id, hint = '') => {
    const input = h('input', {
      type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxLength: MAX_LEN, autocomplete: 'off', 'aria-label': label,
    });
    return { input, wrap: field(label, Object.assign(input, { id }), hint) };
  };

  const info = () => h('div', { class: 'stack' },
    h('p', { class: 'hint' }, `Der Code besteht aus ${MIN_LEN} bis ${MAX_LEN} Ziffern. Die App fragt ihn beim Öffnen und nach ${AUTO_LOCK_MS / 60000} Minuten im Hintergrund.`),
    h('p', { class: 'hint' }, 'Wichtig: Der Code sperrt nur die App. Die Daten werden dadurch nicht verschlüsselt. Sicherungsdateien kannst du beim Sichern mit einem Passwort verschlüsseln.'),
    h('p', { class: 'hint' }, 'Vergisst du den Code, lässt sich die App nur leeren. Alle Daten auf diesem Gerät sind dann weg. Mit einer Sicherung stellst du sie wieder her.'));

  function viewOff() {
    clear(body);
    const a = codeInput('Neuer Code', 'lock-new');
    const b = codeInput('Code wiederholen', 'lock-again');
    const err = h('div');
    const save = async () => {
      err.replaceChildren();
      if (!isValidCode(a.input.value)) { err.append(errorText(`Der Code besteht aus ${MIN_LEN} bis ${MAX_LEN} Ziffern.`)); a.input.focus(); return; }
      if (a.input.value !== b.input.value) { err.append(errorText('Die beiden Eingaben sind nicht gleich.')); b.input.focus(); return; }
      try {
        await setCode(a.input.value);
        toast('Code-Schutz ist eingeschaltet.');
        onChanged();
        viewOn();
      } catch (e) {
        err.append(errorText(e.message));
      }
    };
    b.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    body.append(
      h('p', { class: 'dialog-text' }, 'Mit einem Zahlencode ist die App für andere gesperrt, die dein Gerät in die Hand nehmen.'),
      a.wrap, b.wrap, err, info());
    sh.setActions(
      h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
      h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Code einschalten'));
    a.input.focus({ preventScroll: true });
  }

  function viewOn() {
    clear(body);
    body.append(
      h('p', { class: 'lock-on' }, icon('lock', 20), 'Der Code-Schutz ist eingeschaltet.'),
      h('div', { class: 'stack' },
        h('button', { class: 'btn primary block', type: 'button', onclick: () => { sh.close(); onLockNow(); } }, icon('lock', 18), 'Jetzt sperren'),
        h('button', { class: 'btn block', type: 'button', onclick: viewChange }, 'Code ändern'),
        h('button', { class: 'btn danger-outline block', type: 'button', onclick: viewRemove }, 'Code-Schutz ausschalten')),
      info());
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Fertig'));
  }

  /** Fragt den aktuellen Code ab und führt dann action() aus. */
  async function confirmCurrent(input, err, action) {
    err.replaceChildren();
    let res;
    try { res = await verifyCode(input.value); } catch (e) { err.append(errorText(e.message)); return; }
    if (!res.ok) {
      err.append(errorText(res.wait > 0 ? `Zu viele Fehlversuche. Bitte warte ${res.wait} Sekunden.` : 'Der aktuelle Code ist falsch.'));
      input.value = '';
      input.focus();
      return;
    }
    await action();
  }

  function viewChange() {
    clear(body);
    const cur = codeInput('Aktueller Code', 'lock-cur');
    const a = codeInput('Neuer Code', 'lock-new');
    const b = codeInput('Neuen Code wiederholen', 'lock-again');
    const err = h('div');
    const save = () => confirmCurrent(cur.input, err, async () => {
      if (!isValidCode(a.input.value)) { err.append(errorText(`Der neue Code besteht aus ${MIN_LEN} bis ${MAX_LEN} Ziffern.`)); a.input.focus(); return; }
      if (a.input.value !== b.input.value) { err.append(errorText('Die beiden neuen Eingaben sind nicht gleich.')); b.input.focus(); return; }
      try {
        await setCode(a.input.value);
        toast('Code geändert.');
        onChanged();
        viewOn();
      } catch (e) {
        err.append(errorText(e.message));
      }
    });
    b.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    body.append(cur.wrap, a.wrap, b.wrap, err);
    sh.setActions(
      h('button', { class: 'btn', type: 'button', onclick: viewOn }, 'Zurück'),
      h('button', { class: 'btn primary', type: 'button', onclick: save }, 'Code ändern'));
    cur.input.focus({ preventScroll: true });
  }

  function viewRemove() {
    clear(body);
    const cur = codeInput('Aktueller Code', 'lock-cur');
    const err = h('div');
    const save = () => confirmCurrent(cur.input, err, async () => {
      try {
        await removeCode();
        toast('Code-Schutz ist ausgeschaltet.');
        onChanged();
        viewOff();
      } catch (e) {
        err.append(errorText(e.message));
      }
    });
    cur.input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    body.append(h('p', { class: 'dialog-text' }, 'Gib zum Ausschalten deinen Code ein. Danach öffnet sich die App ohne Code.'), cur.wrap, err);
    sh.setActions(
      h('button', { class: 'btn', type: 'button', onclick: viewOn }, 'Zurück'),
      h('button', { class: 'btn danger', type: 'button', onclick: save }, 'Ausschalten'));
    cur.input.focus({ preventScroll: true });
  }

  if (isLockEnabled()) viewOn();
  else viewOff();
  return sh;
}

