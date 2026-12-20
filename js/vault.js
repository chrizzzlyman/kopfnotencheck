// Notentresor: Noten werden nur verschlüsselt gespeichert und sind nur mit dem Notenpasswort lesbar.
//
// Verfahren (Web Crypto, läuft ganz auf dem Gerät):
//  - Schlüssel: PBKDF2-HMAC-SHA256 aus Passwort und zufälligem Salt (600 000 Runden) -> AES-256-GCM.
//  - Der Schlüssel ist nicht exportierbar und liegt nur im Arbeitsspeicher. Er wird nirgends gespeichert.
//  - Jede Klasse hat einen eigenen verschlüsselten Datensatz (store "vault", id "class:<Klassen-ID>"), jedes Speichern
//    nutzt einen neuen zufälligen 12-Byte-Nonce. Die Datensatz-ID ist als "additional data" an den Geheimtext gebunden,
//    ein vertauschter oder veränderter Datensatz wird deshalb abgewiesen.
//  - Der Datensatz "meta" enthält Salt, Rundenzahl und eine verschlüsselte Prüfzeile, mit der ein Passwort geprüft wird.
//  - Nach einer einstellbaren Zeit ohne Eingabe (Standard 2 Minuten) oder beim Verlassen der App wird der Schlüssel
//    verworfen und die entschlüsselten Daten werden aus dem Arbeitsspeicher entfernt.
// Ein vergessenes Passwort lässt sich nicht zurücksetzen. Es gibt keine Hintertür.

import * as db from './db.js';
import { cryptoSupported } from './backup-crypto.js';
import { cleanData, emptyData } from './grades.js';

export { cryptoSupported };

export const ITERATIONS = 600000;
export const MIN_PASSWORD_LEN = 10;
export const MAX_PASSWORD_LEN = 200;
export const AUTOLOCK_OPTIONS = [1, 2, 5, 10]; // Minuten
export const DEFAULT_AUTOLOCK = 2;

const ITER_MIN = 100000;
const ITER_MAX = 2000000;
const CHECK_TEXT = 'lehrertasche-notentresor';
const META_ID = 'meta';
const CLASS_PREFIX = 'class:';
const FAILS = 'vault:fails';
const AUTOLOCK = 'vault:autolock';
const FREE_ATTEMPTS = 5;
const MAX_BLOB_CHARS = 4_000_000;

/** Ein Datensatz ist nur so groß, wie ein Klassensatz Noten je sein kann. */
export const recordId = (classId) => `${CLASS_PREFIX}${classId}`;

export class VaultError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'VaultError';
    this.code = code; // 'locked' | 'password' | 'format' | 'exists' | 'missing'
  }
}

/** Ereignisse: 'lock' (Schlüssel verworfen), 'unlock'. */
export const vaultEvents = new EventTarget();

let key = null; // CryptoKey, nicht exportierbar
const cache = new Map(); // Klassen-ID -> Notendaten im Klartext (nur solange entsperrt)
let deadline = 0;
let autoMs = DEFAULT_AUTOLOCK * 60000;
let timer = null;
let writeChain = Promise.resolve();

// ---------------------------------------------------------------- Hilfen

const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromB64(str) {
  if (typeof str !== 'string' || str.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(str)) throw new VaultError('format', 'bad base64');
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Prüft ein neues Notenpasswort. Gibt eine Fehlermeldung zurück oder '' wenn es passt. */
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD_LEN) return `Das Notenpasswort braucht mindestens ${MIN_PASSWORD_LEN} Zeichen.`;
  if (pw.length > MAX_PASSWORD_LEN) return `Das Passwort darf höchstens ${MAX_PASSWORD_LEN} Zeichen haben.`;
  if (new Set(pw).size < 4) return 'Das Passwort ist zu einfach. Nimm mehr verschiedene Zeichen oder mehrere Wörter.';
  if (/^\d+$/.test(pw)) return 'Ein Passwort nur aus Ziffern ist zu leicht zu erraten. Nimm Buchstaben oder mehrere Wörter dazu.';
  return '';
}

async function deriveKey(password, salt, iterations) {
  if (!cryptoSupported()) throw new VaultError('format', 'Dieser Browser kann nicht verschlüsseln. Öffne die App über https://.');
  const base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function seal(k, id, plaintext) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, k, enc.encode(plaintext)));
  return { iv: toB64(iv), data: toB64(data) };
}

async function open(k, id, rec) {
  const iv = fromB64(rec.iv);
  const data = fromB64(rec.data);
  if (iv.length !== 12 || data.length < 16) throw new VaultError('format', 'Ungültiger Datensatz.');
  try {
    return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, k, data));
  } catch {
    throw new VaultError('password', 'Falsches Passwort oder veränderte Daten.');
  }
}

// ---------------------------------------------------------------- Zustand

export const isUnlocked = () => key !== null;
export const vaultMeta = () => db.get('vault', META_ID);
export const vaultExists = async () => !!(await vaultMeta());

/** Alle Klassen-IDs, zu denen Noten gespeichert sind (ohne zu entschlüsseln). */
export async function classesWithGrades() {
  return (await db.getAll('vault')).filter((r) => r.id.startsWith(CLASS_PREFIX)).map((r) => r.id.slice(CLASS_PREFIX.length));
}

/** Verlängert die Zeit bis zur automatischen Sperre. */
export function touch() {
  if (key) deadline = Date.now() + autoMs;
}

function checkIdle() {
  if (key && Date.now() > deadline) lock();
}

function startTimer() {
  clearInterval(timer);
  timer = setInterval(checkIdle, 3000);
}

/** Verwirft den Schlüssel und alle entschlüsselten Daten. */
export function lock() {
  const was = key !== null;
  key = null;
  cache.clear();
  clearInterval(timer);
  timer = null;
  if (was) vaultEvents.dispatchEvent(new Event('lock'));
}

export async function getAutoLock() {
  const m = await db.metaGet(AUTOLOCK, DEFAULT_AUTOLOCK);
  return Number.isFinite(m) && m > 0 && m <= 60 ? m : DEFAULT_AUTOLOCK;
}

export async function setAutoLock(minutes) {
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 60) throw new VaultError('format', 'Ungültige Zeit.');
  await db.metaSet(AUTOLOCK, minutes);
  autoMs = minutes * 60000;
  touch();
}

// Eingaben verlängern die Zeit, Rückkehr in die App prüft sofort
if (typeof document !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'touchstart']) document.addEventListener(type, touch, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkIdle(); });
  window.addEventListener('pagehide', () => lock());
}

// ---------------------------------------------------------------- Einrichten und Entsperren

/** Richtet den Notentresor ein und entsperrt ihn. */
export async function setup(password) {
  const problem = passwordProblem(password);
  if (problem) throw new VaultError('format', problem);
  if (await vaultExists()) throw new VaultError('exists', 'Es gibt schon einen Notentresor.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await deriveKey(password, salt, ITERATIONS);
  const check = await seal(k, META_ID, CHECK_TEXT);
  await db.put('vault', { id: META_ID, v: 1, kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: toB64(salt), ...check });
  autoMs = (await getAutoLock()) * 60000;
  key = k;
  touch();
  startTimer();
  vaultEvents.dispatchEvent(new Event('unlock'));
}

/** Sekunden Wartezeit nach zu vielen Fehlversuchen (0 = Eingabe erlaubt). */
export function waitSeconds(fails, now = Date.now()) {
  if (!fails || fails.n < FREE_ATTEMPTS) return 0;
  const wait = Math.min(900, 30 * 2 ** (fails.n - FREE_ATTEMPTS)) * 1000;
  return Math.max(0, Math.ceil((fails.last + wait - now) / 1000));
}

export async function pendingWait() {
  return waitSeconds(await db.metaGet(FAILS, null));
}

/** Entsperrt mit dem Passwort. Ergebnis { ok } oder { ok: false, wait, left }. */
export async function unlock(password) {
  const meta = await vaultMeta();
  if (!meta) throw new VaultError('missing', 'Es gibt noch keinen Notentresor.');
  const fails = await db.metaGet(FAILS, null);
  const wait = waitSeconds(fails);
  if (wait > 0) return { ok: false, wait, left: 0 };
  const iter = Number(meta.iter);
  if (!(iter >= ITER_MIN && iter <= ITER_MAX)) throw new VaultError('format', 'Der Notentresor ist beschädigt.');
  const k = await deriveKey(String(password), fromB64(meta.salt), iter);
  let good = false;
  try {
    good = (await open(k, META_ID, meta)) === CHECK_TEXT;
  } catch (e) {
    if (!(e instanceof VaultError) || e.code !== 'password') throw e;
  }
  if (!good) {
    const next = { n: (fails ? fails.n : 0) + 1, last: Date.now() };
    await db.metaSet(FAILS, next);
    return { ok: false, wait: waitSeconds(next), left: Math.max(0, FREE_ATTEMPTS - next.n) };
  }
  if (fails) await db.metaSet(FAILS, null);
  autoMs = (await getAutoLock()) * 60000;
  key = k;
  touch();
  startTimer();
  vaultEvents.dispatchEvent(new Event('unlock'));
  return { ok: true };
}

// ---------------------------------------------------------------- Noten lesen und schreiben

const needKey = () => {
  if (!key) throw new VaultError('locked', 'Der Notentresor ist gesperrt.');
  return key;
};

/** Notendaten einer Klasse (entschlüsselt). Nur im Arbeitsspeicher, solange der Tresor entsperrt ist. */
export async function loadClass(classId) {
  const k = needKey();
  if (cache.has(classId)) return cache.get(classId);
  const rec = await db.get('vault', recordId(classId));
  let data = emptyData();
  if (rec) {
    try {
      data = cleanData(JSON.parse(await open(k, recordId(classId), rec)));
    } catch (e) {
      if (e instanceof VaultError) throw e;
      throw new VaultError('format', 'Die Noten dieser Klasse konnten nicht gelesen werden.');
    }
  }
  if (!key) throw new VaultError('locked', 'Der Notentresor ist gesperrt.'); // zwischendurch gesperrt
  cache.set(classId, data);
  return data;
}

/** Verschlüsselt und speichert die Noten einer Klasse. Schreibvorgänge laufen nacheinander. */
export function saveClass(classId, data) {
  const k = needKey();
  const snapshot = JSON.stringify(cleanData(data)); // Stand zum Zeitpunkt des Aufrufs
  const job = writeChain.then(async () => {
    const sealed = await seal(k, recordId(classId), snapshot);
    await db.put('vault', { id: recordId(classId), v: 1, ...sealed });
  });
  writeChain = job.catch(() => {});
  touch();
  return job;
}

/** Löscht die Noten einer Klasse. */
export async function deleteClassGrades(classId) {
  cache.delete(classId);
  await db.del('vault', recordId(classId));
}

/** Ändert das Notenpasswort. Alle Datensätze werden neu verschlüsselt, ganz oder gar nicht. */
export async function changePassword(oldPassword, newPassword) {
  const problem = passwordProblem(newPassword);
  if (problem) throw new VaultError('format', problem);
  const meta = await vaultMeta();
  if (!meta) throw new VaultError('missing', 'Es gibt noch keinen Notentresor.');
  const oldKey = await deriveKey(String(oldPassword), fromB64(meta.salt), Number(meta.iter));
  if ((await open(oldKey, META_ID, meta).catch(() => '')) !== CHECK_TEXT) throw new VaultError('password', 'Das aktuelle Passwort stimmt nicht.');
  const records = (await db.getAll('vault')).filter((r) => r.id.startsWith(CLASS_PREFIX));
  const plain = [];
  for (const r of records) plain.push([r.id, await open(oldKey, r.id, r)]);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const newKey = await deriveKey(newPassword, salt, ITERATIONS);
  const ops = [{ store: 'vault', put: { id: META_ID, v: 1, kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: toB64(salt), ...(await seal(newKey, META_ID, CHECK_TEXT)) } }];
  for (const [id, text] of plain) ops.push({ store: 'vault', put: { id, v: 1, ...(await seal(newKey, id, text)) } });
  await writeChain; // laufende Speichervorgänge abwarten
  await db.batch(ops);
  cache.clear();
  key = newKey;
  touch();
}

/** Löscht den ganzen Notentresor (alle Noten aller Klassen, Passwort). Nicht rückgängig zu machen. */
export async function removeVault() {
  lock();
  const all = await db.getAll('vault');
  await db.batch(all.map((r) => ({ store: 'vault', del: r.id })));
  await db.metaSet(FAILS, null);
}

// ---------------------------------------------------------------- Sicherung

const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;
const okRec = (r) => r && typeof r.iv === 'string' && typeof r.data === 'string' && r.iv.length === 16 && r.data.length <= MAX_BLOB_CHARS && B64_RE.test(r.iv) && B64_RE.test(r.data);

/** Prüft Notendatensätze aus einer Sicherung. Es werden nur Geheimtexte im erwarteten Format übernommen. */
export function cleanVaultRecords(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const r of list) {
    if (!r || typeof r.id !== 'string') continue;
    if (r.id === META_ID) {
      if (okRec(r) && typeof r.salt === 'string' && r.salt.length === 24 && B64_RE.test(r.salt) && Number(r.iter) >= ITER_MIN && Number(r.iter) <= ITER_MAX) {
        out.push({ id: META_ID, v: 1, kdf: 'PBKDF2-SHA256', iter: Number(r.iter), salt: r.salt, iv: r.iv, data: r.data });
      }
    } else if (r.id.startsWith(CLASS_PREFIX) && r.id.length > CLASS_PREFIX.length && r.id.length <= 80 && okRec(r)) {
      out.push({ id: r.id, v: 1, iv: r.iv, data: r.data });
    }
  }
  return out;
}

/**
 * Entscheidet, was beim Wiederherstellen mit Noten geschieht.
 * Rückgabe: { records, mode } mit mode 'none' (keine Noten in der Sicherung), 'restore' (Tresor wird übernommen),
 * 'same' (gleicher Tresor: nur die Noten werden abgeglichen) oder 'conflict' (anderer Tresor: Noten werden NICHT übernommen).
 */
export async function planVaultRestore(records) {
  const clean = cleanVaultRecords(records);
  const meta = clean.find((r) => r.id === META_ID);
  if (!meta) return { records: [], mode: 'none' };
  const mine = await vaultMeta();
  if (!mine) return { records: clean, mode: 'restore' };
  // gleicher Tresor = genau dieselbe Prüfzeile (Salt, Nonce und Geheimtext), nur dann passen die Noten zum Schlüssel dieses Geräts
  if (mine.salt === meta.salt && mine.iv === meta.iv && mine.data === meta.data) return { records: clean.filter((r) => r.id !== META_ID), mode: 'same' };
  return { records: [], mode: 'conflict' };
}
