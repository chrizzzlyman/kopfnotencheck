// Termine als .ics-Datei (iCalendar) speichern und aus .ics-Dateien einlesen.
// Damit lassen sich Termine mit Google Calendar, Apple Kalender, Outlook und anderen austauschen.
// Es gibt keine Verbindung zu einem Dienst: Die Datei wird auf dem Gerät erzeugt oder gelesen.

import { addDays, diffDays, pad, isoOf, toMinutes, fromMinutes, WEEKDAYS_MO } from './dates.js';
import { cleanEvent, occursOn, DEFAULT_MINUTES, REMIND_TIMED, REMIND_ALLDAY } from './plan.js';

export const esc = (t) => String(t).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const unesc = (t) => String(t).replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** Faltet Zeilen nach RFC 5545 (höchstens 75 Byte, nie mitten in einem Zeichen). */
export function fold(line) {
  const enc = new TextEncoder();
  const out = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compactDate = (s) => s.replace(/-/g, '');
const compactDateTime = (s, t) => `${compactDate(s)}T${t.replace(':', '')}00`;
const BYDAY = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']; // 0 = Montag

function eventLines(ev, { className = '', stamp, url = '' } = {}) {
  const lines = ['BEGIN:VEVENT', `UID:${ev.id}@lehrertasche`, `DTSTAMP:${stamp}`];
  if (ev.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(ev.date)}`);
    lines.push(`DTEND;VALUE=DATE:${compactDate(addDays(ev.endDate, 1))}`); // Ende ist in iCalendar der Tag danach
  } else {
    lines.push(`DTSTART:${compactDateTime(ev.date, ev.start)}`);
    lines.push(`DTEND:${compactDateTime(ev.date, ev.end)}`);
  }
  lines.push(`SUMMARY:${esc(ev.title)}`);
  if (ev.place) lines.push(`LOCATION:${esc(ev.place)}`);
  const desc = [className ? `Klasse: ${className}` : '', ev.notes].filter(Boolean).join('\n');
  if (desc) lines.push(`DESCRIPTION:${esc(desc)}`);
  if (url) lines.push(`URL:${url}`);
  if (ev.repeat !== 'none') {
    const until = ev.until ? `;UNTIL=${compactDate(ev.until)}${ev.allDay ? '' : 'T235959'}` : '';
    const days = ev.repeatDays.map((d) => BYDAY[d]).join(',');
    const rule = {
      daily: 'FREQ=DAILY',
      weekly: `FREQ=WEEKLY;BYDAY=${days}`,
      biweekly: `FREQ=WEEKLY;INTERVAL=2;BYDAY=${days}`,
      monthly: 'FREQ=MONTHLY',
      yearly: 'FREQ=YEARLY',
    }[ev.repeat];
    lines.push(`RRULE:${rule}${until}`);
    for (const d of ev.exdates) lines.push(ev.allDay ? `EXDATE;VALUE=DATE:${compactDate(d)}` : `EXDATE:${compactDateTime(d, ev.start)}`);
  }
  if (ev.remind !== null && ev.remind !== undefined) {
    const base = ev.allDay ? 8 * 60 : 0; // ganztägig: Erinnerung relativ zu 8:00 Uhr, also vom Tagesbeginn aus gerechnet
    const trigger = -(ev.remind - base);
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(ev.title)}`);
    lines.push(`TRIGGER:${trigger < 0 ? '-' : ''}PT${Math.abs(trigger)}M`.replace('PT0M', 'PT0S'));
    lines.push('END:VALARM');
  }
  lines.push('END:VEVENT');
  return lines;
}

/** Erzeugt den Text einer .ics-Datei. classNames: Map Klassen-ID -> Name (nur für die Beschreibung). */
export function buildIcs(events, { classNames = new Map(), now = new Date(), url = '' } = {}) {
  const stamp = `${isoOf(now).replace(/-/g, '')}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lehrertasche//DE', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Lehrertasche'];
  for (const ev of events) lines.push(...eventLines(ev, { className: classNames.get(ev.classId) || '', stamp, url }));
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// ------------------------------------------------------------------ Einlesen

function unfold(text) {
  return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}

/** "DTSTART;TZID=Europe/Berlin:20261221T100000" -> { name, params, value } */
function parseLine(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i).split(';');
  const params = {};
  for (const p of head.slice(1)) {
    const [k, ...v] = p.split('=');
    params[k.toUpperCase()] = v.join('=').replace(/^"|"$/g, '');
  }
  return { name: head[0].toUpperCase(), params, value: line.slice(i + 1) };
}

/** Rechnet Datum und Uhrzeit aus einer anderen Zeitzone in die Ortszeit des Geräts um. */
function zonedToLocal(y, mo, d, hh, mm, tz) {
  const guess = Date.UTC(y, mo - 1, d, hh, mm);
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const p = Object.fromEntries(f.formatToParts(guess).map((x) => [x.type, x.value]));
    const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
    return new Date(guess - (asUtc - guess));
  } catch {
    return new Date(y, mo - 1, d, hh, mm); // unbekannte Zeitzone: Zeit unverändert übernehmen
  }
}

/** Liest Datum oder Datum mit Uhrzeit. Gibt { date, time, allDay } zurück oder null. */
function parseDateValue(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (m[4] === undefined || (params.VALUE || '').toUpperCase() === 'DATE') return { date: `${m[1]}-${m[2]}-${m[3]}`, time: '', allDay: true };
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  let local;
  if (m[7]) local = new Date(Date.UTC(y, mo - 1, d, hh, mm));
  else if (params.TZID) local = zonedToLocal(y, mo, d, hh, mm, params.TZID);
  else local = new Date(y, mo - 1, d, hh, mm);
  return { date: isoOf(local), time: `${pad(local.getHours())}:${pad(local.getMinutes())}`, allDay: false };
}

function parseDuration(v) {
  const m = /^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const minutes = (Number(m[2] || 0) * 7 + Number(m[3] || 0)) * 1440 + Number(m[4] || 0) * 60 + Number(m[5] || 0);
  return m[1] ? -minutes : minutes;
}

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EVENTS = 2000;

/**
 * Liest eine .ics-Datei. Gibt { events, total, simplified, skipped } zurück:
 * events      bereinigte Termine (ohne ID-Vergabe, siehe importEvents)
 * simplified  Termine, deren Wiederholung die App nicht kennt (nur der erste Termin wird übernommen)
 * skipped     Einträge ohne Beginn, abgesagte oder einzeln verschobene Termine einer Serie
 */
export function parseIcs(text, { newId }) {
  if (typeof text !== 'string' || text.length > MAX_BYTES) throw new Error('Die Datei ist zu groß oder keine Kalenderdatei.');
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('Das ist keine Kalenderdatei (.ics).');
  const lines = unfold(text);
  const events = [];
  let simplified = 0;
  let skipped = 0;
  let total = 0;
  let cur = null;
  let alarm = false;
  for (const line of lines) {
    const up = line.toUpperCase();
    if (up === 'BEGIN:VEVENT') { cur = { exdates: [], extra: {} }; alarm = false; continue; }
    if (!cur) continue;
    if (up === 'BEGIN:VALARM') { alarm = true; continue; }
    if (up === 'END:VALARM') { alarm = false; continue; }
    if (up === 'END:VEVENT') {
      total += 1;
      const r = finishEvent(cur, newId);
      if (r === 'skip') skipped += 1;
      else if (r) {
        if (r.simplified) simplified += 1;
        if (events.length < MAX_EVENTS) events.push(r.event);
      } else skipped += 1;
      cur = null;
      continue;
    }
    const p = parseLine(line);
    if (!p) continue;
    if (alarm) {
      if (p.name === 'TRIGGER' && cur.trigger === undefined) cur.trigger = p;
      continue;
    }
    switch (p.name) {
      case 'SUMMARY': cur.title = unesc(p.value); break;
      case 'DESCRIPTION': cur.notes = unesc(p.value); break;
      case 'LOCATION': cur.place = unesc(p.value); break;
      case 'DTSTART': cur.start = parseDateValue(p.value, p.params); break;
      case 'DTEND': cur.end = parseDateValue(p.value, p.params); break;
      case 'DURATION': cur.duration = parseDuration(p.value); break;
      case 'RRULE': cur.rrule = p.value; break;
      case 'STATUS': cur.status = p.value.toUpperCase(); break;
      case 'RECURRENCE-ID': cur.override = true; break;
      case 'EXDATE':
        for (const v of p.value.split(',')) {
          const d = parseDateValue(v, p.params);
          if (d) cur.exdates.push(d.date);
        }
        break;
      default: break;
    }
  }
  return { events, total, simplified, skipped };
}

function finishEvent(c, newId) {
  if (c.status === 'CANCELLED' || c.override || !c.start) return 'skip';
  const title = (c.title || '').trim() || '(Ohne Titel)';
  const base = { id: newId(), title, notes: c.notes || '', place: c.place || '', color: 'blue', classId: '' };
  let simplified = false;
  if (c.start.allDay) {
    let endDate = c.start.date;
    if (c.end && c.end.allDay) endDate = addDays(c.end.date, -1);
    else if (c.duration) endDate = addDays(c.start.date, Math.max(0, Math.ceil(c.duration / 1440) - 1));
    if (endDate < c.start.date) endDate = c.start.date;
    Object.assign(base, { allDay: true, date: c.start.date, endDate });
  } else {
    let end = '';
    if (c.end && !c.end.allDay) {
      end = c.end.date === c.start.date ? c.end.time : '23:59'; // über Mitternacht: am Tagesende abschneiden
    } else if (c.duration) {
      const total = toMinutes(c.start.time) + c.duration;
      end = total < 24 * 60 ? fromMinutes(total) : '23:59';
    }
    Object.assign(base, { allDay: false, date: c.start.date, start: c.start.time, end });
  }
  // Wiederholung
  if (c.rrule) {
    const rule = Object.fromEntries(c.rrule.split(';').map((x) => x.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.toUpperCase(), v]));
    const interval = Number(rule.INTERVAL || 1);
    const byday = (rule.BYDAY || '').split(',').filter(Boolean);
    const plainDays = byday.every((d) => BYDAY.includes(d)); // "2MO" (zweiter Montag) kennt die App nicht
    let repeat = null;
    if (rule.FREQ === 'DAILY' && interval === 1 && !byday.length) repeat = 'daily';
    else if (rule.FREQ === 'WEEKLY' && (interval === 1 || interval === 2) && plainDays) repeat = interval === 1 ? 'weekly' : 'biweekly';
    else if (rule.FREQ === 'MONTHLY' && interval === 1 && !byday.length && !rule.BYSETPOS && (!rule.BYMONTHDAY || Number(rule.BYMONTHDAY) === Number(base.date.slice(8)))) repeat = 'monthly';
    else if (rule.FREQ === 'YEARLY' && interval === 1 && !byday.length && !rule.BYMONTH) repeat = 'yearly';
    if (repeat) {
      base.repeat = repeat;
      if (repeat === 'weekly' || repeat === 'biweekly') base.repeatDays = byday.length ? byday.map((d) => BYDAY.indexOf(d)) : [];
      if (rule.UNTIL) {
        const u = parseDateValue(rule.UNTIL, {});
        if (u) base.until = u.date;
      } else if (rule.COUNT) {
        // Anzahl in ein Enddatum umrechnen: so lange Tage durchgehen, bis genug Termine gezählt sind
        const probe = cleanEvent({ ...base, endDate: base.date });
        let count = 0;
        let last = base.date;
        const n = Number(rule.COUNT);
        if (probe && n > 0 && n <= 1000) {
          for (let i = 0; i <= 3660 && count < n; i++) {
            const d = addDays(base.date, i);
            if (occursOn(probe, d)) { count += 1; last = d; }
          }
          base.until = last;
        }
      }
      base.exdates = c.exdates;
    } else simplified = true;
  }
  // Erinnerung (nur Werte, die die App anbietet)
  if (c.trigger) {
    const related = (c.trigger.params.RELATED || 'START').toUpperCase();
    const min = parseDuration(c.trigger.value);
    if (min !== null && related === 'START') {
      const options = base.allDay ? REMIND_ALLDAY : REMIND_TIMED;
      const asked = base.allDay ? 8 * 60 - min : -min; // ganztägig: Beginn ist 0:00, die App rechnet ab 8:00 Uhr
      if (options.includes(asked)) base.remind = asked;
    }
  }
  const event = cleanEvent({ ...base, createdAt: Date.now() });
  return event ? { event, simplified } : null;
}

/** Schlüssel, um doppelte Termine beim erneuten Einlesen zu erkennen. */
export const eventKey = (e) => [e.title, e.date, e.endDate, e.start, e.end, e.repeat, e.repeatDays.join(''), e.until].join('|');

export { WEEKDAYS_MO, diffDays };
