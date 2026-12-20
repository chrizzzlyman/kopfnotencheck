// Passwort-Verschlüsselung der Sicherungsdatei (Web Crypto, läuft ganz auf dem Gerät).
//
// Schlüssel: PBKDF2-HMAC-SHA256 aus Passwort und zufälligem Salt (600 000 Runden) -> AES-256.
// Verschlüsselung: AES-256-GCM mit zufälligem 12-Byte-Nonce. GCM erkennt falsche Passwörter und veränderte Dateien.
// Die Datei bleibt eine JSON-Textdatei. Außer den Verfahrensangaben steht nichts im Klartext (keine Namen, keine Zahlen).
//
//   { "format": "lehrertasche-backup-encrypted", "version": 1, "kdf": "PBKDF2-SHA256", "iterations": 600000,
//     "cipher": "AES-256-GCM", "salt": "<base64>", "iv": "<base64>", "data": "<base64>" }

export const ENC_FORMAT = 'lehrertasche-backup-encrypted';
export const MIN_PASSWORD_LEN = 8;
export const MAX_PASSWORD_LEN = 200;

const VERSION = 1;
const KDF = 'PBKDF2-SHA256';
const CIPHER = 'AES-256-GCM';
const ITERATIONS = 600000;
const ITER_MIN = 100000; // Schutz vor manipulierten Dateien: weder zu schwach noch so hoch, dass das Gerät hängt
const ITER_MAX = 2000000;
const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;

/** Fehler mit Kennung: 'password' (falsches Passwort oder veränderte Datei), 'format' (keine gültige Datei), 'unsupported'. */
export class CryptoError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'CryptoError';
    this.code = code;
  }
}

/** Web Crypto gibt es nur auf https:// und localhost. */
export const cryptoSupported = () => !!(globalThis.crypto && globalThis.crypto.subtle && globalThis.crypto.getRandomValues);

/** Ist das Objekt eine verschlüsselte Sicherung (an der Kennung erkannt)? */
export const isEncryptedBackup = (o) => !!o && typeof o === 'object' && o.format === ENC_FORMAT;

/** Prüft ein Passwort. Gibt eine Fehlermeldung zurück oder '' wenn es passt. */
export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD_LEN) return `Das Passwort braucht mindestens ${MIN_PASSWORD_LEN} Zeichen.`;
  if (pw.length > MAX_PASSWORD_LEN) return `Das Passwort darf höchstens ${MAX_PASSWORD_LEN} Zeichen haben.`;
  return '';
}

// ---------------------------------------------------------------- Hilfen

function toBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function fromBase64(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(str) || str.length % 4 !== 0) throw new CryptoError('format', 'bad base64');
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Zusätzlich authentifizierte Angaben: Wer Verfahren oder Rundenzahl in der Datei ändert, macht sie unlesbar. */
const aad = (iterations) => new TextEncoder().encode(`${ENC_FORMAT}|${VERSION}|${KDF}|${CIPHER}|${iterations}`);

async function deriveKey(password, salt, iterations) {
  // NFKC: dasselbe Passwort ergibt auf jedem Gerät dieselben Bytes (z. B. ä als ein oder als zwei Zeichen)
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(password).normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// ---------------------------------------------------------------- Verschlüsseln und Entschlüsseln

/** Verschlüsselt einen Text. Gibt das Objekt für die Sicherungsdatei zurück. */
export async function encryptText(plaintext, password) {
  if (!cryptoSupported()) throw new CryptoError('unsupported', 'Verschlüsselung steht in diesem Browser nicht zur Verfügung.');
  const problem = passwordProblem(password);
  if (problem) throw new CryptoError('password', problem);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LEN));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const key = await deriveKey(password, salt, ITERATIONS);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(ITERATIONS), tagLength: TAG_LEN * 8 }, key, new TextEncoder().encode(plaintext));
  return {
    format: ENC_FORMAT,
    version: VERSION,
    kdf: KDF,
    iterations: ITERATIONS,
    cipher: CIPHER,
    salt: toBase64(salt),
    iv: toBase64(new Uint8Array(iv)),
    data: toBase64(new Uint8Array(cipher)),
  };
}

/** Prüft den Aufbau der Datei (ohne Passwort). Gibt die entpackten Bytes zurück. */
function readEnvelope(env) {
  const bad = () => new CryptoError('format', 'Die verschlüsselte Sicherung ist beschädigt oder unvollständig.');
  if (!isEncryptedBackup(env)) throw bad();
  if (env.version !== VERSION) throw new CryptoError('format', 'Diese Sicherung stammt von einer neueren Version der App.');
  if (env.kdf !== KDF || env.cipher !== CIPHER) throw bad();
  if (!Number.isInteger(env.iterations) || env.iterations < ITER_MIN || env.iterations > ITER_MAX) throw bad();
  let salt;
  let iv;
  let data;
  try {
    salt = fromBase64(env.salt);
    iv = fromBase64(env.iv);
    data = fromBase64(env.data);
  } catch {
    throw bad();
  }
  if (salt.length !== SALT_LEN || iv.length !== IV_LEN || data.length < TAG_LEN) throw bad();
  return { salt, iv, data, iterations: env.iterations };
}

/** Entschlüsselt eine Sicherung und gibt den Text zurück. Wirft CryptoError 'password' bei falschem Passwort. */
export async function decryptEnvelope(env, password) {
  if (!cryptoSupported()) throw new CryptoError('unsupported', 'Entschlüsseln steht in diesem Browser nicht zur Verfügung. Öffne die App über https:// oder localhost.');
  const { salt, iv, data, iterations } = readEnvelope(env);
  const key = await deriveKey(password, salt, iterations);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(iterations), tagLength: TAG_LEN * 8 }, key, data);
    return new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    throw new CryptoError('password', 'Das Passwort passt nicht, oder die Datei ist beschädigt.');
  }
}
