// Datums- und Zeithilfen für Kalender und Aufgaben. Alles mit Datumstexten "JJJJ-MM-TT" und Uhrzeiten "HH:MM".
// Die Funktionen rechnen mit dem Datum des Kalenders, nicht mit 24-Stunden-Blöcken. Sommer- und Winterzeit stören also nicht.

export const pad = (n) => String(n).padStart(2, '0');

export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
/** Wochentage ab Montag (so steht die Woche im Kalender). */
export const WEEKDAYS_MO = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = (now = new Date()) => isoOf(now);

export const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && parse(s) !== null;
export const isTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** "2026-12-24" -> Date (lokal, mittags) oder null bei ungültigem Datum. Mittags, damit kein Zeitwechsel das Datum verschiebt. */
export function parse(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(y, mo - 1, d, 12, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

export function addDays(s, n) {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}

export function addMonths(s, n) {
  const d = parse(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoOf(d);
}

/** Kalendertage von a bis b (positiv, wenn b später liegt). */
export function diffDays(a, b) {
  const x = parse(a);
  const y = parse(b);
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86400000);
}

/** 0 = Sonntag … 6 = Samstag */
export const weekday = (s) => parse(s).getDay();

/** 0 = Montag … 6 = Sonntag */
export const weekdayMo = (s) => (weekday(s) + 6) % 7;

export const mondayOf = (s) => addDays(s, -weekdayMo(s));

/** Kalenderwoche nach ISO 8601 (Woche mit dem ersten Donnerstag des Jahres ist KW 1). */
export function isoWeek(s) {
  const thursday = addDays(s, 3 - weekdayMo(s));
  const year = Number(thursday.slice(0, 4));
  const jan1 = `${year}-01-01`;
  return 1 + Math.floor(diffDays(jan1, thursday) / 7);
}

export const dayOf = (s) => Number(s.slice(8, 10));
export const monthOf = (s) => Number(s.slice(5, 7)) - 1; // 0 = Januar
export const yearOf = (s) => Number(s.slice(0, 4));

export const firstOfMonth = (s) => `${s.slice(0, 7)}-01`;

/** "21.12.2026" */
export const deDate = (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '');
/** "21.12." */
export const deDayMonth = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}.`;
/** "Mo, 21.12.2026" */
export const deWeekdayDate = (s) => `${WD_SHORT[weekday(s)]}, ${deDate(s)}`;
/** "Montag, 21. Dezember 2026" */
export const deLongDate = (s) => `${WEEKDAYS_LONG[weekday(s)]}, ${dayOf(s)}. ${MONTHS[monthOf(s)]} ${yearOf(s)}`;
/** "Dezember 2026" */
export const deMonthYear = (s) => `${MONTHS[monthOf(s)]} ${yearOf(s)}`;

/** "heute", "morgen", "gestern", sonst "Mo, 21.12." (mit Jahr, wenn es nicht das laufende ist) */
export function relativeDay(s, today = todayStr()) {
  const n = diffDays(today, s);
  if (n === 0) return 'heute';
  if (n === 1) return 'morgen';
  if (n === -1) return 'gestern';
  return `${WD_SHORT[weekday(s)]}, ${deDayMonth(s)}${yearOf(s) !== yearOf(today) ? yearOf(s) : ''}`;
}

/** "HH:MM" -> Minuten seit Mitternacht */
export const toMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Minuten seit Mitternacht -> "HH:MM" (über 24 Uhr wird abgeschnitten) */
export function fromMinutes(min) {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Zeitpunkt (ms seit 1970, Ortszeit des Geräts) für Datum und Uhrzeit. */
export function toTimestamp(s, t = '00:00') {
  const d = parse(s);
  d.setHours(Number(t.slice(0, 2)), Number(t.slice(3, 5)), 0, 0);
  return d.getTime();
}

/** Datum und Uhrzeit eines Zeitpunkts. */
export function fromTimestamp(ts) {
  const d = new Date(ts);
  return { date: isoOf(d), time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/**
 * Die Wochen eines Monats für die Monatsansicht: immer volle Wochen von Montag bis Sonntag.
 * Rückgabe: Liste von Wochen, jede { week: KW, days: ["JJJJ-MM-TT" × 7] }.
 */
export function monthWeeks(s) {
  const first = firstOfMonth(s);
  const start = mondayOf(first);
  const lastDay = addDays(addMonths(first, 1), -1);
  const weeks = [];
  for (let monday = start; monday <= lastDay; monday = addDays(monday, 7)) {
    weeks.push({ week: isoWeek(monday), days: Array.from({ length: 7 }, (_, i) => addDays(monday, i)) });
  }
  return weeks;
}

// ------------------------------------------------------------------ Feiertage

/** Ostersonntag (Gaußsche Osterformel in der Fassung von Meeus, Jones und Butcher). */
export function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export const STATES = [
  { code: 'BW', name: 'Baden-Württemberg' }, { code: 'BY', name: 'Bayern' }, { code: 'BE', name: 'Berlin' },
  { code: 'BB', name: 'Brandenburg' }, { code: 'HB', name: 'Bremen' }, { code: 'HH', name: 'Hamburg' },
  { code: 'HE', name: 'Hessen' }, { code: 'MV', name: 'Mecklenburg-Vorpommern' }, { code: 'NI', name: 'Niedersachsen' },
  { code: 'NW', name: 'Nordrhein-Westfalen' }, { code: 'RP', name: 'Rheinland-Pfalz' }, { code: 'SL', name: 'Saarland' },
  { code: 'SN', name: 'Sachsen' }, { code: 'ST', name: 'Sachsen-Anhalt' }, { code: 'SH', name: 'Schleswig-Holstein' },
  { code: 'TH', name: 'Thüringen' },
];

const ALL = 'all';
// rule: 'MM-TT' (fester Tag) oder Zahl (Tage nach Ostern). states: ALL oder Liste von Bundesländern.
const HOLIDAYS = [
  ['Neujahr', '01-01', ALL],
  ['Heilige Drei Könige', '01-06', ['BW', 'BY', 'ST']],
  ['Internationaler Frauentag', '03-08', ['BE', 'MV']],
  ['Karfreitag', -2, ALL],
  ['Ostersonntag', 0, ['BB']],
  ['Ostermontag', 1, ALL],
  ['Tag der Arbeit', '05-01', ALL],
  ['Christi Himmelfahrt', 39, ALL],
  ['Pfingstsonntag', 49, ['BB']],
  ['Pfingstmontag', 50, ALL],
  ['Fronleichnam', 60, ['BW', 'BY', 'HE', 'NW', 'RP', 'SL']],
  ['Mariä Himmelfahrt', '08-15', ['SL']],
  ['Weltkindertag', '09-20', ['TH']],
  ['Tag der Deutschen Einheit', '10-03', ALL],
  ['Reformationstag', '10-31', ['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH']],
  ['Allerheiligen', '11-01', ['BW', 'BY', 'NW', 'RP', 'SL']],
  ['Buß- und Bettag', 'bub', ['SN']],
  ['1. Weihnachtstag', '12-25', ALL],
  ['2. Weihnachtstag', '12-26', ALL],
];

/**
 * Gesetzliche Feiertage eines Jahres als { "JJJJ-MM-TT": Name }.
 * region: 'de' = nur Feiertage, die in allen Bundesländern gelten · Kürzel eines Bundeslandes · 'none' = keine.
 * Schulferien sind nicht dabei, sie ändern sich jedes Jahr und stehen nicht fest.
 */
export function holidays(year, region = 'de') {
  const out = {};
  if (region === 'none' || !region) return out;
  const eas = easter(year);
  for (const [name, rule, states] of HOLIDAYS) {
    if (region === 'de' ? states !== ALL : states !== ALL && !states.includes(region)) continue;
    let date;
    if (rule === 'bub') date = addDays(`${year}-11-23`, -(((weekdayMo(`${year}-11-23`) + 7) - 2) % 7 || 7)); // Mittwoch vor dem 23. November
    else if (typeof rule === 'number') date = addDays(eas, rule);
    else date = `${year}-${rule}`;
    out[date] = name;
  }
  return out;
}

/** Name des Feiertags an einem Datum oder ''. */
export function holidayName(s, region = 'de') {
  return holidays(yearOf(s), region)[s] || '';
}
