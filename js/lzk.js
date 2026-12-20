// Abgabelisten für Lernzielkontrollen (LZK).
//
// Eine Liste gehört zu einer Klasse: { id, classId, title, date, createdAt, handed }
// handed = { [studentId]: Zeitstempel }. Wer in handed steht, hat abgegeben; alle anderen fehlen noch.

import * as db from './db.js';
import { uid, todayIso } from './util.js';

/** Neueste Kontrolle zuerst (nach Datum der Kontrolle, dann nach Anlegen). */
export const sortLzk = (list) =>
  list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0));

export async function listLzk(classId) {
  return sortLzk(await db.getAllBy('lzk', 'classId', classId));
}

export const getLzk = (id) => db.get('lzk', id);

export async function createLzk({ classId, title, date }) {
  const lzk = { id: uid(), classId, title: title.trim(), date: date || todayIso(), createdAt: Date.now(), handed: {} };
  await db.put('lzk', lzk);
  return lzk;
}

/** Ändert Titel und Datum. Gibt die neue Fassung zurück. */
export async function updateLzk(lzk, { title, date }) {
  const next = { ...lzk, title: title.trim(), date: date || '' };
  await db.put('lzk', next);
  return next;
}

export const removeLzk = (id) => db.del('lzk', id);

/** Markiert ein Kind als abgegeben (on = true, mit Zeitpunkt) oder wieder als fehlend. Gibt die neue Fassung zurück. */
export function withHanded(lzk, studentId, on, ts = Date.now()) {
  const handed = { ...lzk.handed };
  if (on) handed[studentId] = ts;
  else delete handed[studentId];
  return { ...lzk, handed };
}

export const saveLzk = (lzk) => db.put('lzk', lzk);

/** Zählt nur Kinder, die heute in der Klasse sind (entfernte Kinder bleiben unberücksichtigt). */
export function lzkStats(lzk, students) {
  const missing = students.filter((s) => !(s.id in lzk.handed));
  return { total: students.length, done: students.length - missing.length, missing };
}

/**
 * Überblick über alle Klassen für das Startmenü: classId -> { lists, incomplete }.
 * "incomplete" zählt die Listen, bei denen noch mindestens ein Kind fehlt.
 */
export async function summaryByClass() {
  const [all, students] = await Promise.all([db.getAll('lzk'), db.getAll('students')]);
  const kids = new Map();
  for (const s of students) {
    if (!kids.has(s.classId)) kids.set(s.classId, []);
    kids.get(s.classId).push(s);
  }
  const out = new Map();
  for (const l of all) {
    const sum = out.get(l.classId) || { lists: 0, incomplete: 0 };
    sum.lists += 1;
    const st = lzkStats(l, kids.get(l.classId) || []);
    if (st.total > 0 && st.missing.length > 0) sum.incomplete += 1;
    out.set(l.classId, sum);
  }
  return out;
}

/** Entfernt ein Kind aus allen Listen seiner Klasse (nach dem Löschen des Kindes). */
export async function forgetStudent(classId, studentId) {
  const lists = await db.getAllBy('lzk', 'classId', classId);
  const changed = lists.filter((l) => studentId in l.handed);
  if (!changed.length) return;
  await db.batch(changed.map((l) => ({ store: 'lzk', put: withHanded(l, studentId, false) })));
}

/** Prüft Listen aus einer Sicherungsdatei. classIds: Klassen, die in der Sicherung vorkommen. */
export function cleanLzkBackup(list, classIds) {
  return (Array.isArray(list) ? list : [])
    .filter((l) => l && l.id && classIds.has(l.classId) && typeof l.title === 'string')
    .map((l) => ({
      id: l.id,
      classId: l.classId,
      title: l.title.slice(0, 120),
      date: typeof l.date === 'string' ? l.date : '',
      createdAt: Number.isFinite(l.createdAt) ? l.createdAt : 0,
      handed: Object.fromEntries(Object.entries(l.handed && typeof l.handed === 'object' ? l.handed : {}).filter(([, v]) => Number.isFinite(v))),
    }));
}
