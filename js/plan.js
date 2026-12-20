// Termine und Aufgaben: Datenmodell, Wiederholungen, Tagesübersicht und Erinnerungszeiten.
//
// Termin: { id, title, date, endDate, allDay, start, end, classId, color, place, notes,
//           repeat, repeatDays, until, exdates, remind, createdAt }
//   date/endDate  "JJJJ-MM-TT". Mehrtägig (endDate > date) nur ohne Wiederholung und ganztägig.
//   start/end     "HH:MM" (leer bei ganztägigen Terminen).
//   repeat        none | daily | weekly | biweekly | monthly | yearly
//   repeatDays    bei weekly/biweekly: Wochentage 0 = Montag … 6 = Sonntag
//   until         letzter Tag der Wiederholung (leer = unbegrenzt)
//   exdates       einzelne Termine der Serie, die ausfallen
//   remind        Minuten vor dem Beginn oder null
//
// Aufgabe: { id, title, notes, due, dueTime, classId, important, done, doneTs, remind, createdAt }

import * as db from './db.js';
import { uid } from './util.js';
import {
  addDays, diffDays, weekdayMo, mondayOf, isIso, isTime, toMinutes, fromMinutes, toTimestamp, todayStr, holidays, yearOf,
} from './dates.js';

/** Meldet jede Änderung an Terminen und Aufgaben (für Erinnerungen und Anzeigen). */
export const plan = new EventTarget();
const touch = () => plan.dispatchEvent(new Event('plan'));

export const COLORS = [
  { key: 'blue', label: 'Blau' }, { key: 'green', label: 'Grün' }, { key: 'amber', label: 'Orange' },
  { key: 'violet', label: 'Violett' }, { key: 'red', label: 'Rot' }, { key: 'gray', label: 'Grau' },
];
const COLOR_KEYS = COLORS.map((c) => c.key);

export const REPEATS = [
  { key: 'none', label: 'Nie' }, { key: 'daily', label: 'Jeden Tag' }, { key: 'weekly', label: 'Jede Woche' },
  { key: 'biweekly', label: 'Alle 2 Wochen' }, { key: 'monthly', label: 'Jeden Monat' }, { key: 'yearly', label: 'Jedes Jahr' },
];
const REPEAT_KEYS = REPEATS.map((r) => r.key);

export const DEFAULT_MINUTES = 45; // eine Schulstunde
export const ALLDAY_TIME = '08:00'; // Uhrzeit für Erinnerungen an ganztägige Termine und Aufgaben ohne Uhrzeit

/** Erinnerung: Minuten vor dem Beginn. */
export const REMIND_TIMED = [null, 0, 5, 10, 15, 30, 60, 120, 1440];
export const REMIND_ALLDAY = [null, 0, 840, 1440, 10080];
export const REMIND_TASK = [null, 0, 60, 1440];

export function remindLabel(minutes, kind = 'timed') {
  if (minutes === null || minutes === undefined) return 'Keine Erinnerung';
  if (kind === 'allday') {
    if (minutes === 0) return `Am Tag selbst, ${ALLDAY_TIME} Uhr`;
    if (minutes === 840) return 'Am Vortag, 18:00 Uhr';
    if (minutes === 1440) return `1 Tag vorher, ${ALLDAY_TIME} Uhr`;
    if (minutes === 10080) return `1 Woche vorher, ${ALLDAY_TIME} Uhr`;
  }
  if (kind === 'task') {
    if (minutes === 0) return 'Zur Fälligkeit';
    if (minutes === 60) return '1 Stunde vorher';
    if (minutes === 1440) return '1 Tag vorher';
  }
  if (minutes === 0) return 'Zur Startzeit';
  if (minutes === 60) return '1 Stunde vorher';
  if (minutes === 120) return '2 Stunden vorher';
  if (minutes === 1440) return '1 Tag vorher';
  return `${minutes} Minuten vorher`;
}

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// ------------------------------------------------------------------ Termine bereinigen

/** Macht aus beliebigen Daten einen gültigen Termin oder gibt null zurück (auch für Sicherungsdateien). */
export function cleanEvent(r) {
  if (!r || typeof r !== 'object' || !r.id || typeof r.title !== 'string' || !isIso(r.date)) return null;
  const title = text(r.title, 120);
  if (!title) return null;
  const allDay = !!r.allDay;
  const repeat = REPEAT_KEYS.includes(r.repeat) ? r.repeat : 'none';
  const e = {
    id: String(r.id),
    title,
    date: r.date,
    allDay,
    classId: typeof r.classId === 'string' ? r.classId : '',
    color: COLOR_KEYS.includes(r.color) ? r.color : 'blue',
    place: text(r.place, 120),
    notes: text(r.notes, 2000),
    repeat,
    until: repeat !== 'none' && isIso(r.until) && r.until >= r.date ? r.until : '',
    exdates: Array.isArray(r.exdates) ? [...new Set(r.exdates.filter(isIso))].slice(0, 500) : [],
    createdAt: Number.isFinite(r.createdAt) ? r.createdAt : 0,
  };
  if (repeat === 'weekly' || repeat === 'biweekly') {
    const days = Array.isArray(r.repeatDays) ? [...new Set(r.repeatDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    e.repeatDays = days.length ? days : [weekdayMo(e.date)];
  } else e.repeatDays = [];
  if (allDay) {
    e.start = '';
    e.end = '';
    e.endDate = repeat === 'none' && isIso(r.endDate) && r.endDate >= r.date && diffDays(r.date, r.endDate) <= 366 ? r.endDate : r.date;
  } else {
    e.start = isTime(r.start) ? r.start : '08:00';
    e.end = isTime(r.end) && toMinutes(r.end) > toMinutes(e.start) ? r.end : fromMinutes(toMinutes(e.start) + DEFAULT_MINUTES);
    e.endDate = e.date;
  }
  const options = allDay ? REMIND_ALLDAY : REMIND_TIMED;
  e.remind = Number.isInteger(r.remind) && options.includes(r.remind) ? r.remind : null;
  return e;
}

/** Fehlertext für ein Formular oder ''. Prüft die Eingaben, bevor sie bereinigt werden. */
export function eventProblem(r) {
  if (!text(r.title, 120)) return 'Gib dem Termin einen Titel.';
  if (!isIso(r.date)) return 'Wähle ein Datum.';
  if (r.allDay) {
    if (r.endDate && isIso(r.endDate) && r.endDate < r.date) return 'Das Ende liegt vor dem Beginn.';
  } else {
    if (!isTime(r.start)) return 'Gib eine Startzeit an.';
    if (r.end && isTime(r.end) && toMinutes(r.end) <= toMinutes(r.start)) return 'Das Ende muss nach dem Beginn liegen.';
  }
  if (r.repeat && r.repeat !== 'none' && r.until && isIso(r.until) && r.until < r.date) return 'Die Wiederholung endet vor dem ersten Termin.';
  return '';
}

// ------------------------------------------------------------------ Termine speichern

export const listEvents = () => db.getAll('events');

export async function saveEvent(r) {
  const e = cleanEvent({ ...r, id: r.id || uid(), createdAt: r.createdAt || Date.now() });
  if (!e) throw new Error('Der Termin ist unvollständig.');
  await db.put('events', e);
  touch();
  return e;
}

export async function deleteEvent(id) {
  await db.del('events', id);
  touch();
}

/** Lässt einen einzelnen Termin einer Serie ausfallen. */
export async function skipOccurrence(ev, date) {
  const next = cleanEvent({ ...ev, exdates: [...ev.exdates, date] });
  await db.put('events', next);
  touch();
  return next;
}

// ------------------------------------------------------------------ Wiederholungen

/** Findet an diesem Tag ein Termin statt? */
export function occursOn(ev, d) {
  if (d < ev.date) return false;
  if (ev.repeat === 'none') return d <= ev.endDate;
  if (ev.until && d > ev.until) return false;
  if (ev.exdates.includes(d)) return false;
  switch (ev.repeat) {
    case 'daily': return true;
    case 'weekly': return ev.repeatDays.includes(weekdayMo(d));
    case 'biweekly':
      return ev.repeatDays.includes(weekdayMo(d)) && Math.floor(diffDays(mondayOf(ev.date), mondayOf(d)) / 7) % 2 === 0;
    case 'monthly': return d.slice(8) === ev.date.slice(8);
    case 'yearly': return d.slice(5) === ev.date.slice(5);
    default: return false;
  }
}

function occurrence(ev, d) {
  const startMin = ev.allDay ? 0 : toMinutes(ev.start);
  const endMin = ev.allDay ? 24 * 60 : toMinutes(ev.end);
  const span = ev.repeat === 'none' && ev.allDay ? diffDays(ev.date, ev.endDate) + 1 : 1;
  return {
    kind: 'event',
    ev,
    date: d,
    allDay: ev.allDay,
    start: ev.start,
    end: ev.end,
    startMin,
    endMin,
    dayNo: ev.repeat === 'none' ? diffDays(ev.date, d) + 1 : 1,
    dayCount: span,
    key: `${ev.id}@${d}`,
  };
}

const byTime = (a, b) => (a.allDay === b.allDay ? 0 : a.allDay ? -1 : 1) || a.startMin - b.startMin || a.endMin - b.endMin || a.ev.title.localeCompare(b.ev.title, 'de');

/** Alle Termine eines Tages, ganztägige zuerst, danach nach Uhrzeit. */
export function eventsOn(events, d) {
  return events.filter((ev) => occursOn(ev, d)).map((ev) => occurrence(ev, d)).sort(byTime);
}

/** Termine für jeden Tag von `from` bis `to`: Map Datum -> Liste. */
export function eventsInRange(events, from, to) {
  const map = new Map();
  for (let d = from; d <= to; d = addDays(d, 1)) map.set(d, eventsOn(events, d));
  return map;
}

/** Der nächste Termin, der noch nicht zu Ende ist (innerhalb von `days` Tagen) oder null. */
export function nextEvent(events, now = new Date(), days = 90) {
  const today = todayStr(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i <= days; i++) {
    const d = addDays(today, i);
    const hit = eventsOn(events, d).find((o) => (i > 0 || o.allDay || o.endMin > nowMin));
    if (hit) return hit;
  }
  return null;
}

// ------------------------------------------------------------------ Aufgaben

export function cleanTask(r) {
  if (!r || typeof r !== 'object' || !r.id || typeof r.title !== 'string') return null;
  const title = text(r.title, 200);
  if (!title) return null;
  const due = isIso(r.due) ? r.due : '';
  const t = {
    id: String(r.id),
    title,
    notes: text(r.notes, 2000),
    due,
    dueTime: due && isTime(r.dueTime) ? r.dueTime : '',
    classId: typeof r.classId === 'string' ? r.classId : '',
    important: !!r.important,
    done: !!r.done,
    createdAt: Number.isFinite(r.createdAt) ? r.createdAt : 0,
  };
  if (t.done) t.doneTs = Number.isFinite(r.doneTs) ? r.doneTs : t.createdAt;
  else t.doneTs = 0;
  t.remind = due && Number.isInteger(r.remind) && REMIND_TASK.includes(r.remind) ? r.remind : null;
  return t;
}

export const listTasks = () => db.getAll('tasks');

export async function saveTask(r) {
  const t = cleanTask({ ...r, id: r.id || uid(), createdAt: r.createdAt || Date.now() });
  if (!t) throw new Error('Gib der Aufgabe einen Titel.');
  await db.put('tasks', t);
  touch();
  return t;
}

export async function deleteTask(id) {
  await db.del('tasks', id);
  touch();
}

/** Hakt eine Aufgabe ab oder macht es rückgängig. Gibt die neue Fassung zurück. */
export async function setTaskDone(task, done) {
  const next = cleanTask({ ...task, done, doneTs: done ? Date.now() : 0 });
  await db.put('tasks', next);
  touch();
  return next;
}

export async function clearDoneTasks() {
  const done = (await listTasks()).filter((t) => t.done);
  await db.batch(done.map((t) => ({ store: 'tasks', del: t.id })));
  touch();
  return done.length;
}

/**
 * Wo gehört die Aufgabe hin? overdue (überfällig) · today · week (die nächsten 7 Tage) · later · nodate · done
 */
export function taskBucket(t, today = todayStr()) {
  if (t.done) return 'done';
  if (!t.due) return 'nodate';
  if (t.due < today) return 'overdue';
  if (t.due === today) return 'today';
  return diffDays(today, t.due) <= 7 ? 'week' : 'later';
}

/** Reihenfolge innerhalb einer Liste: Fälligkeit, Uhrzeit, Wichtiges zuerst, dann nach Anlegen. */
export const sortTasks = (list) => list.sort((a, b) =>
  (a.due || '9999').localeCompare(b.due || '9999')
  || (a.dueTime || '99:99').localeCompare(b.dueTime || '99:99')
  || Number(b.important) - Number(a.important)
  || a.createdAt - b.createdAt);

// ------------------------------------------------------------------ Klassen

/** Nach dem Löschen einer Klasse: Termine und Aufgaben bleiben, verlieren aber den Klassenbezug. */
export async function unlinkClass(classId) {
  const [events, tasks] = await Promise.all([listEvents(), listTasks()]);
  const ops = [
    ...events.filter((e) => e.classId === classId).map((e) => ({ store: 'events', put: { ...e, classId: '' } })),
    ...tasks.filter((t) => t.classId === classId).map((t) => ({ store: 'tasks', put: { ...t, classId: '' } })),
  ];
  if (ops.length) await db.batch(ops);
  if (ops.length) touch();
}

// ------------------------------------------------------------------ Tagesübersicht

/**
 * Alles, was an einem Tag ansteht: { holiday, events, tasks }. tasks: Aufgaben mit diesem Fälligkeitstag.
 * region: Bundesland für Feiertage ('de', Kürzel oder 'none').
 */
export function dayItems(events, tasks, d, region = 'de') {
  return {
    holiday: holidays(yearOf(d), region)[d] || '',
    events: eventsOn(events, d),
    tasks: sortTasks(tasks.filter((t) => t.due === d)),
  };
}

// ------------------------------------------------------------------ Erinnerungszeiten

/** Zeitpunkt (ms) einer Erinnerung: `minutes` vor Datum und Uhrzeit. Rechnet nach Kalendertagen (Zeitumstellung stört nicht). */
export function reminderAt(date, time, minutes) {
  const total = toMinutes(time || ALLDAY_TIME) - minutes;
  const shift = Math.floor(total / 1440);
  const minute = ((total % 1440) + 1440) % 1440;
  return toTimestamp(addDays(date, shift), fromMinutes(minute));
}

/**
 * Anstehende Erinnerungen aller Termine und Aufgaben, früheste zuerst.
 * Enthält auch Erinnerungen der letzten `lateMs`, damit eine knapp verpasste noch gemeldet werden kann.
 * Rückgabe: [{ id, at, kind: 'event'|'task', title, date, time, endTime, allDay, classId }]
 */
export function upcomingReminders(events, tasks, { now = Date.now(), days = 60, lateMs = 3 * 3600000, max = 150 } = {}) {
  const out = [];
  const from = addDays(todayStr(new Date(now)), -1);
  const to = addDays(from, days + 1);
  for (const ev of events) {
    if (ev.remind === null || ev.remind === undefined) continue;
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (!occursOn(ev, d)) continue;
      // mehrtägige ganztägige Termine melden sich nur am ersten Tag
      if (ev.repeat === 'none' && d !== ev.date) continue;
      const at = reminderAt(d, ev.allDay ? '' : ev.start, ev.remind);
      if (at < now - lateMs) continue;
      out.push({ id: `e:${ev.id}:${d}`, at, kind: 'event', title: ev.title, date: d, time: ev.allDay ? '' : ev.start, endTime: ev.allDay ? '' : ev.end, allDay: ev.allDay, classId: ev.classId });
    }
  }
  for (const t of tasks) {
    if (t.done || !t.due || t.remind === null || t.remind === undefined) continue;
    const at = reminderAt(t.due, t.dueTime, t.remind);
    if (at < now - lateMs) continue;
    out.push({ id: `t:${t.id}`, at, kind: 'task', title: t.title, date: t.due, time: t.dueTime, endTime: '', allDay: !t.dueTime, classId: t.classId });
  }
  return out.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)).slice(0, max);
}

// ------------------------------------------------------------------ Sicherung

export const cleanEvents = (list) => (Array.isArray(list) ? list.map(cleanEvent).filter(Boolean) : []);
export const cleanTasks = (list) => (Array.isArray(list) ? list.map(cleanTask).filter(Boolean) : []);

// ------------------------------------------------------------------ Einstellungen des Kalenders

/** { view: monat|woche|tag, region: Bundesland für Feiertage, remind: Standard-Erinnerung neuer Termine (Minuten oder null) } */
export async function calSettings() {
  const [view, region, remind] = await Promise.all([db.metaGet('cal:view', 'monat'), db.metaGet('cal:region', 'de'), db.metaGet('cal:remind', 15)]);
  return { view: ['monat', 'woche', 'tag'].includes(view) ? view : 'monat', region: typeof region === 'string' ? region : 'de', remind: remind === null || REMIND_TIMED.includes(remind) ? remind : 15 };
}

export const setCalSetting = (key, value) => db.metaSet(`cal:${key}`, value);
