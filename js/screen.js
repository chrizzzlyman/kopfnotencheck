// Bildschirm anlassen: Solange die App benutzt wird, soll das Gerät nicht abdunkeln und sich nicht sperren.
// Android-App: Fenster-Flag über die Brücke. Browser und installierte Web-App: Screen Wake Lock.
// Damit ein liegengelassenes Tablet keine Namen anzeigt, wird der Bildschirm nach 10 Minuten ohne Berührung
// wieder freigegeben. Dann gilt die normale Zeitsperre des Geräts. Die nächste Berührung holt ihn zurück.

import * as db from './db.js';
import { androidBridge } from './util.js';

const KEY = 'screen:keepOn';
export const IDLE_MS = 10 * 60 * 1000;

let idleMs = IDLE_MS;
let enabled = true; // Standard: an
let idle = false;
let idleTimer = null;
let sentinel = null; // Wake-Lock-Objekt des Browsers
let lastBridge = null; // zuletzt an die Android-App gemeldeter Zustand
let queue = Promise.resolve();
let started = false;

const bridgeFn = () => {
  const b = androidBridge();
  return b && typeof b.setKeepScreenOn === 'function' ? b : null;
};

/** Kann dieses Gerät den Bildschirm wachhalten? */
export function screenSupported() {
  return !!bridgeFn() || (typeof navigator !== 'undefined' && 'wakeLock' in navigator);
}

export const isKeepOn = () => enabled;

const wanted = () => enabled && !idle && document.visibilityState === 'visible';

async function doApply() {
  const on = wanted();
  const bridge = bridgeFn();
  if (bridge) {
    if (lastBridge !== on) {
      lastBridge = on;
      try { bridge.setKeepScreenOn(on); } catch { /* ältere Hülle */ }
    }
    return;
  }
  if (!(typeof navigator !== 'undefined' && 'wakeLock' in navigator)) return;
  if (on && !sentinel) {
    try {
      const s = await navigator.wakeLock.request('screen');
      sentinel = s;
      s.addEventListener('release', () => { if (sentinel === s) sentinel = null; });
    } catch {
      sentinel = null; // Der Browser verweigert es (z. B. Energiesparmodus). Das ist kein Fehler der App.
    }
  } else if (!on && sentinel) {
    const s = sentinel;
    sentinel = null;
    try { await s.release(); } catch { /* schon freigegeben */ }
  }
}

/** Setzt den gewünschten Zustand um. Aufrufe laufen nacheinander, damit nie zwei Anfragen gleichzeitig offen sind. */
function apply() {
  queue = queue.then(doApply, doApply);
  return queue;
}

function armIdle() {
  clearTimeout(idleTimer);
  idleTimer = null;
  if (!enabled) return;
  idleTimer = setTimeout(() => { idle = true; apply(); }, idleMs);
}

function touched() {
  if (!enabled) return;
  const wasIdle = idle;
  idle = false;
  armIdle();
  if (wasIdle) apply();
}

/** Liest die Einstellung und beginnt, den Bildschirm wachzuhalten. */
export async function initScreen() {
  try { enabled = (await db.metaGet(KEY, true)) !== false; } catch { enabled = true; }
  if (!started) {
    started = true;
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
      window.addEventListener(ev, touched, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') touched();
      apply();
    });
  }
  idle = false;
  armIdle();
  return apply();
}

/** Schaltet "Bildschirm anlassen" ein oder aus und merkt es sich. */
export async function setKeepOn(on) {
  enabled = !!on;
  await db.metaSet(KEY, enabled);
  idle = false;
  armIdle();
  return apply();
}

/** Nur für Tests: kürzere Wartezeit bis zur Freigabe. */
export function _setIdleMsForTest(ms) {
  idleMs = ms;
  armIdle();
}
