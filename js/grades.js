// Noten: Rechnen und Bereinigen (reine Funktionen, ohne Oberfläche und ohne Speicher).
//
// Notenskala: 1+ bis 5−, dazu 6. Plus und Minus verändern die Note um einen einstellbaren Wert (Standard 0,25):
// 2+ = 1,75 · 2 = 2,00 · 2− = 2,25. Der Durchschnitt eines Kindes in einem Fach ist der gewichtete Mittelwert
// über alle Leistungen, in denen es eine Note hat. Leistungen ohne Note zählen nicht mit.

import { uid } from './util.js';

export const GRADES = ['1+', '1', '1-', '2+', '2', '2-', '3+', '3', '3-', '4+', '4', '4-', '5+', '5', '5-', '6'];
const GRADE_SET = new Set(GRADES);

/** Anzeige mit echtem Minuszeichen: "2-" -> "2−" */
export const gradeLabel = (code) => String(code).replace('-', '−');

export const TYPES = [
  { key: 'klassenarbeit', label: 'Klassenarbeit', weight: 2 },
  { key: 'test', label: 'Test', weight: 1 },
  { key: 'muendlich', label: 'Mündlich', weight: 1 },
  { key: 'sonstiges', label: 'Sonstiges', weight: 1 },
];
const TYPE_KEYS = new Set(TYPES.map((t) => t.key));
export const typeLabel = (key) => (TYPES.find((t) => t.key === key) || TYPES[3]).label;
export const typeWeight = (key) => (TYPES.find((t) => t.key === key) || TYPES[3]).weight;

export const WEIGHTS = [0.5, 1, 1.5, 2, 3, 4];
export const STEPS = [0.25, 0.3, 0.33, 0.5];
export const DEFAULT_STEP = 0.25;

export const SUBJECT_PRESETS = [
  'Deutsch', 'Mathematik', 'Englisch', 'Sachunterricht', 'Biologie', 'Physik', 'Chemie', 'Geschichte', 'Geografie', 'Politik',
  'Kunst', 'Musik', 'Sport', 'Religion', 'Ethik', 'Informatik', 'Französisch', 'Spanisch', 'Latein',
];

/** Zahlenwert einer Note (1+ = 1 − Schritt) oder null. */
export function gradeValue(code, step = DEFAULT_STEP) {
  if (!GRADE_SET.has(code)) return null;
  const base = Number(code[0]);
  if (code.endsWith('+')) return base - step;
  if (code.endsWith('-')) return base + step;
  return base;
}

/** Gewichteter Durchschnitt aus [{ code, weight }] oder null, wenn keine Note vorliegt. */
export function average(entries, step = DEFAULT_STEP) {
  let sum = 0;
  let weights = 0;
  for (const e of entries) {
    const v = gradeValue(e.code, step);
    if (v === null || !(e.weight > 0)) continue;
    sum += v * e.weight;
    weights += e.weight;
  }
  return weights > 0 ? sum / weights : null;
}

/** "2,33" (auf zwei Stellen gerundet, kaufmännisch) oder "–" */
export function formatAverage(avg) {
  if (avg === null || avg === undefined || !Number.isFinite(avg)) return '–';
  return (Math.round((avg + Number.EPSILON) * 100) / 100).toFixed(2).replace('.', ',');
}

/** Die Note der Skala, die dem Durchschnitt am nächsten liegt, z. B. 2,33 -> "2-" (bei Gleichstand die bessere). */
export function nearestGrade(avg, step = DEFAULT_STEP) {
  if (avg === null || avg === undefined || !Number.isFinite(avg)) return null;
  let best = null;
  let diff = Infinity;
  for (const g of GRADES) {
    const d = Math.abs(gradeValue(g, step) - avg);
    if (d < diff - 1e-9) { best = g; diff = d; }
  }
  return best;
}

/** Durchschnitt eines Kindes in einem Fach. */
export function subjectAverage(subject, studentId, step = DEFAULT_STEP) {
  return average(subject.assessments.map((a) => ({ code: a.grades[studentId], weight: a.weight })), step);
}

/** Durchschnitt der ganzen Klasse in einer Leistung. */
export function assessmentAverage(assessment, studentIds, step = DEFAULT_STEP) {
  return average(studentIds.map((id) => ({ code: assessment.grades[id], weight: 1 })), step);
}

/** Wie viele Kinder haben in einer Leistung eine Note? */
export const gradedCount = (assessment, studentIds) => studentIds.filter((id) => GRADE_SET.has(assessment.grades[id])).length;

// ------------------------------------------------------------------ Bereinigen

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

export const emptyData = () => ({ v: 1, subjects: [] });

/** Macht aus entschlüsselten Daten (oder Unsinn) gültige Notendaten. */
export function cleanData(raw) {
  const out = emptyData();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.subjects)) return out;
  const seen = new Set();
  for (const s of raw.subjects.slice(0, 60)) {
    if (!s || typeof s !== 'object') continue;
    const name = text(s.name, 60);
    if (!name) continue;
    let id = typeof s.id === 'string' && s.id ? s.id.slice(0, 40) : uid();
    if (seen.has(id)) id = uid();
    seen.add(id);
    const assessments = [];
    const aSeen = new Set();
    for (const a of Array.isArray(s.assessments) ? s.assessments.slice(0, 200) : []) {
      if (!a || typeof a !== 'object') continue;
      let aid = typeof a.id === 'string' && a.id ? a.id.slice(0, 40) : uid();
      if (aSeen.has(aid)) aid = uid();
      aSeen.add(aid);
      const grades = {};
      if (a.grades && typeof a.grades === 'object') {
        for (const [sid, code] of Object.entries(a.grades)) if (GRADE_SET.has(code)) grades[sid] = code;
      }
      const weight = Number(a.weight);
      assessments.push({
        id: aid,
        title: text(a.title, 60) || 'Leistung',
        type: TYPE_KEYS.has(a.type) ? a.type : 'sonstiges',
        date: isDate(a.date) ? a.date : '',
        weight: Number.isFinite(weight) && weight > 0 && weight <= 10 ? weight : 1,
        grades,
      });
    }
    out.subjects.push({ id, name, assessments });
  }
  return out;
}

export function newSubject(name) {
  return { id: uid(), name: text(name, 60), assessments: [] };
}

export function newAssessment({ title = '', type = 'klassenarbeit', date = '', weight } = {}) {
  return { id: uid(), title: text(title, 60) || typeLabel(type), type, date, weight: weight || typeWeight(type), grades: {} };
}

/** Entfernt Noten von Kindern, die es nicht mehr gibt. Gibt die Zahl entfernter Noten zurück. */
export function pruneStudents(data, studentIds) {
  const keep = new Set(studentIds);
  let n = 0;
  for (const s of data.subjects) {
    for (const a of s.assessments) {
      for (const sid of Object.keys(a.grades)) if (!keep.has(sid)) { delete a.grades[sid]; n += 1; }
    }
  }
  return n;
}
