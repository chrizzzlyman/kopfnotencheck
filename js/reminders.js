// Erinnerungen an offene Hausaufgaben.
//
// Ohne Server kann eine Web-App sich nicht zu einer festen Uhrzeit melden, wenn sie geschlossen ist.
// Möglich sind:
//  - Zahl am App-Symbol (Badging-API): wird bei jeder Änderung gesetzt und bleibt danach stehen.
//  - Benachrichtigung am Schulmorgen über "Periodic Background Sync": nur Chrome auf Android/Desktop mit
//    installierter App, und der Browser entscheidet selbst, wann geprüft wird. Nicht garantiert.
//  - Erinnerung im Kalender: eine .ics-Datei mit wiederkehrendem Termin und Alarm, ohne Namen.
//  - Android-App: ein Widget auf dem Startbildschirm. Die App übergibt der Android-Hülle bei jeder Änderung
//    die Liste der Kinder mit offenen Hausaufgaben (Vorname und Initial). Die Hülle speichert sie nur lokal.
// Es verlässt nichts das Gerät.

import * as db from './db.js';
import { events, listOpenHomework } from './state.js';
import { plural, shortName, androidBridge, isAndroidApp } from './util.js';
import { plan, listEvents, listTasks, upcomingReminders } from './plan.js';
import { deWeekdayDate } from './dates.js';

const KEY_BADGE = 'remind:badge';
const KEY_PUSH = 'remind:push';
const PERIODIC_TAG = 'offene-hausaufgaben';

// In der Android-App gibt es weder Mitteilungen noch Zahl am Symbol: dort ersetzt das Widget beides.
export const support = () => (isAndroidApp()
  ? { badge: false, notify: false, periodic: false }
  : {
    badge: 'setAppBadge' in navigator,
    notify: 'Notification' in window && 'serviceWorker' in navigator,
    periodic: 'serviceWorker' in navigator && 'PeriodicSyncManager' in window,
  });

export const permission = () => ('Notification' in window ? Notification.permission : 'unsupported');

// ------------------------------------------------------------------ Widget (nur Android-App)

/** Kinder mit offenen Hausaufgaben, ältester offener Eintrag zuerst: [{ n: Kurzname, c: Klasse, k: Anzahl, o: ältester Zeitstempel }] */
export function widgetPayload(rows) {
  const byKid = new Map();
  for (const r of rows) {
    const kid = byKid.get(r.student.id);
    if (kid) kid.k += 1;
    else byKid.set(r.student.id, { n: shortName(r.student.name), c: r.cls.name, k: 1, o: r.obs.ts });
  }
  return { v: 1, ts: Date.now(), total: rows.length, kids: [...byKid.values()].slice(0, 100) };
}

/** Übergibt der Android-App den aktuellen Stand fürs Widget. Gibt die Zahl der Kinder zurück oder null. */
export async function syncWidget() {
  const bridge = androidBridge();
  if (!bridge || typeof bridge.setOpenHomework !== 'function') return null;
  try {
    const payload = widgetPayload(await listOpenHomework());
    bridge.setOpenHomework(JSON.stringify(payload));
    return payload.kids.length;
  } catch (e) {
    console.warn('Widget nicht aktualisiert:', e);
    return null;
  }
}

export async function ensurePermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    try {
      return await Notification.requestPermission();
    } catch {
      return Notification.permission;
    }
  }
  return Notification.permission;
}

export async function getSettings() {
  const [badge, push] = await Promise.all([db.metaGet(KEY_BADGE, false), db.metaGet(KEY_PUSH, false)]);
  return { badge: !!badge, push: !!push };
}

// ------------------------------------------------------------------ Zahl am App-Symbol

/** Setzt die Zahl am App-Symbol auf die Anzahl offener Hausaufgaben (alle Klassen) oder entfernt sie. */
export async function updateBadge() {
  if (!support().badge) return;
  try {
    const enabled = await db.metaGet(KEY_BADGE, false);
    const n = enabled ? (await listOpenHomework()).length : 0;
    if (n > 0) await navigator.setAppBadge(n);
    else if (navigator.clearAppBadge) await navigator.clearAppBadge();
  } catch {
    // Badging ist optional; Fehler (z. B. fehlende Berechtigung) sind kein Problem für die App.
  }
}

export async function setBadge(on) {
  if (on) await ensurePermission(); // iPad/iPhone verlangen für die Zahl am Symbol die Erlaubnis für Mitteilungen
  await db.metaSet(KEY_BADGE, on);
  await updateBadge();
}

// ------------------------------------------------------------------ Benachrichtigung am Morgen (Android/Chrome)

export async function setMorningPush(on) {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
  if (on) {
    const perm = await ensurePermission();
    if (perm !== 'granted') throw new Error('Benachrichtigungen sind nicht erlaubt. Erlaube sie in den Einstellungen deines Geräts oder Browsers für diese App.');
    if (!reg || !reg.periodicSync) throw new Error('Dieses Gerät kann die App nicht im Hintergrund wecken.');
    try {
      await reg.periodicSync.register(PERIODIC_TAG, { minInterval: 12 * 3600 * 1000 });
    } catch {
      throw new Error('Der Browser erlaubt das Wecken im Hintergrund nicht. Installiere die App über das Browsermenü und versuche es erneut.');
    }
  } else if (reg && reg.periodicSync) {
    try { await reg.periodicSync.unregister(PERIODIC_TAG); } catch { /* war nicht registriert */ }
  }
  await db.metaSet(KEY_PUSH, on);
}

/** Zeigt sofort eine Benachrichtigung mit der Zahl offener Hausaufgaben (ohne Namen). */
export async function sendTestNotification() {
  const perm = await ensurePermission();
  if (perm !== 'granted') throw new Error('Benachrichtigungen sind nicht erlaubt. Erlaube sie in den Einstellungen deines Geräts oder Browsers für diese App.');
  const reg = await navigator.serviceWorker.ready;
  const n = (await listOpenHomework()).length;
  await reg.showNotification('Offene Hausaufgaben', {
    body: n ? `${plural(n, 'Hausaufgabe', 'Hausaufgaben')} noch offen.` : 'Alle Hausaufgaben sind erledigt.',
    icon: 'icons/icon-192.png',
    tag: PERIODIC_TAG,
  });
}

// ------------------------------------------------------------------ Kalender-Erinnerung (.ics)

const pad = (n) => String(n).padStart(2, '0');
const esc = (t) => t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

/** Faltet Zeilen nach RFC 5545 (höchstens 75 Byte, nie mitten in einem Zeichen). */
function fold(line) {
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

/**
 * Wiederkehrender Termin Mo bis Fr mit Alarm zur Terminzeit. Enthält keine Namen.
 * time: "HH:MM" (Ortszeit des Geräts, "schwebend", die Kalender-App nutzt die eigene Zeitzone).
 */
export function buildReminderIcs({ time = '07:30', now = new Date(), url = '' } = {}) {
  const [hh, mm] = time.split(':').map(Number);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0);
  if (start <= now) start.setDate(start.getDate() + 1);
  while (start.getDay() === 0 || start.getDay() === 6) start.setDate(start.getDate() + 1);
  const end = new Date(start.getTime() + 15 * 60000);
  const local = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const text = 'Öffne die Lehrertasche und sieh nach, welche Hausaufgaben noch offen sind.';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lehrertasche//DE',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:hausaufgaben-erinnerung-${stamp}@lehrertasche`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${local(start)}`,
    `DTEND:${local(end)}`,
    'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
    `SUMMARY:${esc('Offene Hausaufgaben prüfen')}`,
    `DESCRIPTION:${esc(text)}`,
    url ? `URL:${url}` : null,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc('Offene Hausaufgaben prüfen')}`,
    'TRIGGER:PT0S',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

// ------------------------------------------------------------------ Termine und Aufgaben
//
// Wer meldet sich wann?
//  - Android-App: ein Systemalarm (AlarmManager) weckt die App zur genauen Zeit, auch wenn sie geschlossen ist.
//    Die Web-App übergibt der Hülle die Liste der nächsten Erinnerungen bei jeder Änderung.
//  - Browser/installierte Web-App: solange sie geöffnet ist, prüft ein Zeitgeber alle 20 Sekunden. Zusätzlich kann
//    Chrome die App gelegentlich im Hintergrund wecken (nicht garantiert). iPhone/iPad: nur bei geöffneter App.
//  - Verlässlich überall: .ics-Datei mit Alarm in die Kalender-App des Geräts übernehmen.
// In Mitteilungen stehen der Titel des Termins und Datum, Zeit, Klasse. Mit der Einstellung "Titel verbergen"
// steht dort nur "Termin" oder "Aufgabe". Namen von Kindern gehören nie hinein.

export const KEY_QUEUE = 'remind:queue';
export const KEY_FIRED = 'remind:fired';
const KEY_HIDE = 'remind:hideTitles';
const KEY_ASKED = 'remind:asked';
const KEY_AGENDA_PUSH = 'remind:agendaPush';
export const AGENDA_TAG = 'termine-und-aufgaben';
const QUEUE_DAYS = 30;
const QUEUE_MAX = 100;
const FIRE_LATE_MS = 3 * 3600000;
const TICK_MS = 20000;

/** Wandelt anstehende Erinnerungen in Mitteilungstexte um. classNames: Map Klassen-ID -> Name. */
export function buildQueue(eventList, taskList, { classNames = new Map(), hideTitles = false, now = Date.now() } = {}) {
  return upcomingReminders(eventList, taskList, { now, days: QUEUE_DAYS, lateMs: FIRE_LATE_MS, max: QUEUE_MAX }).map((r) => {
    const when = r.kind === 'event' && !r.allDay
      ? `${deWeekdayDate(r.date)}, ${r.time}${r.endTime ? `–${r.endTime}` : ''} Uhr`
      : r.time ? `${deWeekdayDate(r.date)}, ${r.time} Uhr` : `${deWeekdayDate(r.date)}${r.kind === 'event' ? ', ganztägig' : ''}`;
    const cls = r.classId && classNames.get(r.classId);
    return {
      id: r.id,
      at: r.at,
      title: hideTitles ? (r.kind === 'event' ? 'Termin' : 'Aufgabe') : r.title,
      body: `${hideTitles ? `${r.kind === 'event' ? 'Termin' : 'Aufgabe'}: ` : ''}${when}${cls && !hideTitles ? ` · ${cls}` : ''}`,
      route: r.kind === 'event' ? `#/kalender/tag/${r.date}` : '#/aufgaben',
    };
  });
}

export const fireKey = (item) => `${item.id}@${item.at}`;

export async function getAgendaSettings() {
  const [hideTitles, agendaPush] = await Promise.all([db.metaGet(KEY_HIDE, false), db.metaGet(KEY_AGENDA_PUSH, false)]);
  return { hideTitles: !!hideTitles, agendaPush: !!agendaPush };
}

export async function setHideTitles(on) {
  await db.metaSet(KEY_HIDE, !!on);
  await syncReminders();
}

/** Erlaubnis für Mitteilungen. Fragt höchstens einmal von sich aus nach (askOnce), danach nur auf ausdrücklichen Wunsch. */
export async function ensureReminderPermission({ askOnce = true } = {}) {
  const bridge = androidBridge();
  if (bridge && typeof bridge.notificationPermission === 'function') {
    const p = bridge.notificationPermission();
    if (p === 'granted' || p === 'denied') return p;
    if (askOnce && await db.metaGet(KEY_ASKED, false)) return p;
    await db.metaSet(KEY_ASKED, true);
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve('default'), 60000);
      window.__kopfNotifPerm = (result) => { clearTimeout(timer); resolve(result); };
      try { bridge.requestNotificationPermission(); } catch { clearTimeout(timer); resolve('default'); }
    });
  }
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  if (askOnce && await db.metaGet(KEY_ASKED, false)) return 'default';
  await db.metaSet(KEY_ASKED, true);
  return ensurePermission();
}

let queue = [];

/** Berechnet die Erinnerungen neu, übergibt sie der Android-Hülle und legt sie für den Service Worker ab. */
export async function syncReminders() {
  try {
    const [evs, tks, classes, hide] = await Promise.all([listEvents(), listTasks(), db.getAll('classes'), db.metaGet(KEY_HIDE, false)]);
    queue = buildQueue(evs, tks, { classNames: new Map(classes.map((c) => [c.id, c.name])), hideTitles: !!hide });
    await db.metaSet(KEY_QUEUE, { v: 1, ts: Date.now(), items: queue });
    const bridge = androidBridge();
    if (bridge && typeof bridge.setReminders === 'function') bridge.setReminders(JSON.stringify({ v: 1, items: queue }));
    return queue.length;
  } catch (e) {
    console.warn('Erinnerungen nicht aktualisiert:', e);
    return null;
  }
}

export const queuedReminders = () => queue.slice();

async function showWeb(item) {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  if (perm === 'granted' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(item.title, { body: item.body, icon: 'icons/icon-192.png', tag: fireKey(item), data: { route: item.route } });
      return;
    } catch { /* weiter mit dem Hinweis in der App */ }
  }
  // Kein Systemhinweis möglich: Hinweis in der App
  const { toast } = await import('./ui.js');
  toast(`${item.title} · ${item.body}`, { duration: 12000, action: 'Öffnen', onAction: () => { location.hash = item.route; } });
}

/** Meldet fällige Erinnerungen (nur Browser; in der Android-App übernimmt das der Systemalarm). */
export async function checkDue(now = Date.now()) {
  if (isAndroidApp() || !queue.length) return 0;
  const fired = (await db.metaGet(KEY_FIRED, {})) || {};
  let n = 0;
  for (const item of queue) {
    const key = fireKey(item);
    if (item.at > now || item.at < now - FIRE_LATE_MS || fired[key]) continue;
    fired[key] = now;
    n += 1;
    await showWeb(item);
  }
  if (n) {
    for (const k of Object.keys(fired)) if (fired[k] < now - 3 * 86400000) delete fired[k];
    await db.metaSet(KEY_FIRED, fired);
  }
  return n;
}

/** Schaltet die gelegentliche Prüfung im Hintergrund (Chrome mit installierter App) ein oder aus. */
export async function setAgendaPush(on) {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
  if (on) {
    const perm = await ensureReminderPermission({ askOnce: false });
    if (perm !== 'granted') throw new Error('Mitteilungen sind nicht erlaubt. Erlaube sie in den Einstellungen deines Geräts oder Browsers für diese App.');
    if (!reg || !reg.periodicSync) throw new Error('Dieses Gerät kann die App nicht im Hintergrund wecken.');
    try {
      await reg.periodicSync.register(AGENDA_TAG, { minInterval: 15 * 60 * 1000 });
    } catch {
      throw new Error('Der Browser erlaubt das Wecken im Hintergrund nicht. Installiere die App über das Browsermenü und versuche es erneut.');
    }
  } else if (reg && reg.periodicSync) {
    try { await reg.periodicSync.unregister(AGENDA_TAG); } catch { /* war nicht registriert */ }
  }
  await db.metaSet(KEY_AGENDA_PUSH, !!on);
}

/** Zeigt sofort eine Testmitteilung. */
export async function sendAgendaTest() {
  const perm = await ensureReminderPermission({ askOnce: false });
  if (perm !== 'granted') throw new Error('Mitteilungen sind nicht erlaubt. Erlaube sie in den Einstellungen deines Geräts oder Browsers für diese App.');
  const bridge = androidBridge();
  if (bridge && typeof bridge.showTestNotification === 'function') {
    bridge.showTestNotification();
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification('Testmitteilung', { body: 'So melden sich Termine und Aufgaben.', icon: 'icons/icon-192.png', tag: 'test', data: { route: '#/kalender' } });
}

// ------------------------------------------------------------------ Start

export function initReminders() {
  let timer = null;
  events.addEventListener('homework', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { updateBadge(); syncWidget(); }, 350); // kurz warten, bis das Speichern abgeschlossen ist
  });
  let planTimer = null;
  plan.addEventListener('plan', () => {
    clearTimeout(planTimer);
    planTimer = setTimeout(() => { syncReminders().then(() => checkDue()); }, 350);
  });
  updateBadge();
  syncWidget();
  syncReminders().then(() => checkDue());
  if (!isAndroidApp()) {
    setInterval(() => { if (document.visibilityState === 'visible') checkDue(); }, TICK_MS);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkDue(); });
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (e) => {
        const d = e.data;
        if (d && d.type === 'route' && typeof d.route === 'string' && /^#\/[\w\-/]{0,80}$/.test(d.route)) location.hash = d.route;
      });
    }
  }
}
