// Zahlencode (Sperrbildschirm).
//
// Der Code sperrt die Oberfläche der App, verschlüsselt die Daten aber NICHT. Gespeichert wird nur ein
// gesalzener Hash (PBKDF2-SHA-256), nie der Code selbst. Nach mehreren Fehlversuchen gibt es Wartezeiten.
// Es verlässt nichts das Gerät.

import * as db from './db.js';
import { androidBridge } from './util.js';

const KEY = 'lock';
const FAILS = 'lock:fails';
const ITERATIONS = 150000;
const FREE_ATTEMPTS = 5;

export const MIN_LEN = 4;
export const MAX_LEN = 8;
/** So lange darf die App im Hintergrund sein, bevor der Code wieder gefragt wird. */
export const AUTO_LOCK_MS = 5 * 60 * 1000;

let enabled = false;
let codeLength = 0;

export const isLockEnabled = () => enabled;
export const lockLength = () => codeLength;
export const isValidCode = (code) => new RegExp(`^\\d{${MIN_LEN},${MAX_LEN}}$`).test(code);

const b64 = (bytes) => btoa(String.fromCharCode(...bytes));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(code, salt, iterations) {
  if (!globalThis.crypto || !crypto.subtle) throw new Error('Dieser Browser kann den Code nicht sicher speichern.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}

/** Liest den Zustand aus dem Speicher und meldet der Android-App, ob Vorschaubilder gesperrt werden sollen. */
export async function refreshLockState() {
  const rec = await db.metaGet(KEY, null);
  enabled = !!(rec && rec.hash && rec.salt);
  codeLength = enabled ? rec.len : 0;
  const bridge = androidBridge();
  if (bridge && typeof bridge.setSecure === 'function') {
    try { bridge.setSecure(enabled); } catch { /* ältere Hülle */ }
  }
  return enabled;
}

export async function setCode(code) {
  if (!isValidCode(code)) throw new Error(`Der Code besteht aus ${MIN_LEN} bis ${MAX_LEN} Ziffern.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(code, salt, ITERATIONS);
  await db.metaSet(KEY, { v: 1, salt: b64(salt), hash: b64(hash), iter: ITERATIONS, len: code.length });
  await db.metaSet(FAILS, null);
  await refreshLockState();
}

export async function removeCode() {
  await db.metaSet(KEY, null);
  await db.metaSet(FAILS, null);
  await refreshLockState();
}

/** Sekunden, die nach zu vielen Fehlversuchen noch zu warten sind (0 = Eingabe erlaubt). */
export function waitSeconds(fails, now = Date.now()) {
  if (!fails || fails.n < FREE_ATTEMPTS) return 0;
  const wait = Math.min(900, 30 * 2 ** (fails.n - FREE_ATTEMPTS)) * 1000;
  return Math.max(0, Math.ceil((fails.last + wait - now) / 1000));
}

export const pendingWait = async () => waitSeconds(await db.metaGet(FAILS, null));

/**
 * Prüft einen Code. Ergebnis: { ok } oder { ok: false, wait, left }
 * wait: Sekunden Wartezeit (0 = keine), left: freie Versuche bis zur Wartezeit.
 */
export async function verifyCode(code) {
  const rec = await db.metaGet(KEY, null);
  if (!rec) return { ok: true };
  const fails = await db.metaGet(FAILS, null);
  const wait = waitSeconds(fails);
  if (wait > 0) return { ok: false, wait, left: 0 };
  const got = await derive(code, unb64(rec.salt), rec.iter);
  const want = unb64(rec.hash);
  let diff = got.length ^ want.length;
  for (let i = 0; i < want.length; i++) diff |= (got[i] ?? 0) ^ want[i];
  if (diff === 0) {
    if (fails) await db.metaSet(FAILS, null);
    return { ok: true };
  }
  const next = { n: (fails ? fails.n : 0) + 1, last: Date.now() };
  await db.metaSet(FAILS, next);
  return { ok: false, wait: waitSeconds(next), left: Math.max(0, FREE_ATTEMPTS - next.n) };
}

/** Löscht alle Daten dieser App, auch den Code. Für "Code vergessen". */
export async function wipeEverything() {
  await db.wipeAll();
  await refreshLockState();
}
