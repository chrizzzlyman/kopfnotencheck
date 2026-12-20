// Kalender: Monat, Woche, Tag. Tippen auf einen freien Zeitraum legt einen Termin an, Wischen blättert.

import { h, clear, uid, plural } from '../util.js';
import { icon, openSheet, field, errorText, toast, confirmDialog, infoDialog, sameRoute } from '../ui.js';
import * as db from '../db.js';
import {
  plan, listEvents, listTasks, eventsOn, calSettings, setCalSetting, REMIND_TIMED, remindLabel,
} from '../plan.js';
import {
  MONTHS, MONTHS_SHORT, WEEKDAYS_MO, STATES, todayStr, isIso, addDays, addMonths, mondayOf, isoWeek, monthWeeks,
  dayOf, monthOf, yearOf, deLongDate, weekday, holidays, fromMinutes,
} from '../dates.js';
import { openEventForm, classOptions, shareIcs } from './event-form.js';
import { openTaskForm, taskRow } from './tasks.js';
import { parseIcs, eventKey } from '../ics.js';

const HOUR = 48; // Höhe einer Stunde in px (muss zu --hour im CSS passen)
const VIEWS = [{ key: 'monat', label: 'Monat' }, { key: 'woche', label: 'Woche' }, { key: 'tag', label: 'Tag' }];
const VIEW_KEYS = VIEWS.map((v) => v.key);

const clock = { timer: null };

// ------------------------------------------------------------------ Überlappende Termine nebeneinander legen

/** Weist Terminen eines Tages Spalten zu. Rückgabe: Liste { occ, lane, lanes }. */
export function layoutDay(occs) {
  const items = occs.filter((o) => !o.allDay).map((occ) => ({ occ, start: occ.startMin, end: Math.max(occ.endMin, occ.startMin + 20) }));
  items.sort((a, b) => a.start - b.start || b.end - a.end);
  const out = [];
  let cluster = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = [];
    for (const it of cluster) {
      let lane = lanes.findIndex((end) => end <= it.start);
      if (lane < 0) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = it.end;
      it.lane = lane;
    }
    for (const it of cluster) out.push({ occ: it.occ, lane: it.lane, lanes: lanes.length });
    cluster = [];
  };
  for (const it of items) {
    if (cluster.length && it.start >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.end);
  }
  if (cluster.length) flush();
  return out;
}

// ------------------------------------------------------------------ Hilfen

const stepDate = (view, date, dir) => (view === 'monat' ? addMonths(date, dir) : addDays(date, view === 'woche' ? 7 * dir : dir));

function titleOf(view, date) {
  if (view === 'monat') return { main: `${MONTHS[monthOf(date)]} ${yearOf(date)}`, sub: '' };
  if (view === 'tag') return { main: `${WEEKDAYS_MO[(weekday(date) + 6) % 7]}, ${dayOf(date)}. ${MONTHS_SHORT[monthOf(date)]} ${yearOf(date)}`, sub: `KW ${isoWeek(date)}` };
  const mon = mondayOf(date);
  const sun = addDays(mon, 6);
  const same = monthOf(mon) === monthOf(sun);
  const main = same
    ? `${dayOf(mon)}.–${dayOf(sun)}. ${MONTHS_SHORT[monthOf(sun)]} ${yearOf(sun)}`
    : `${dayOf(mon)}. ${MONTHS_SHORT[monthOf(mon)]} – ${dayOf(sun)}. ${MONTHS_SHORT[monthOf(sun)]} ${yearOf(sun)}`;
  return { main, sub: `KW ${isoWeek(mon)}` };
}

// ------------------------------------------------------------------ Hauptansicht

export async function renderCalendar(app, isCurrent = sameRoute(), parts = []) {
  const [events, tasks, classes, settings] = await Promise.all([listEvents(), listTasks(), classOptions(), calSettings()]);
  if (!isCurrent()) return;
  const classNames = new Map(classes.map((c) => [c.id, c.name]));
  const st = {
    view: VIEW_KEYS.includes(parts[0]) ? parts[0] : settings.view,
    date: isIso(parts[1]) ? parts[1] : todayStr(),
    sel: null,
    region: settings.region,
    defRemind: settings.remind,
    events,
    tasks: tasks.filter((t) => !t.done),
  };
  st.sel = st.date;
  const holCache = new Map();
  const holidayOf = (d) => {
    const y = yearOf(d);
    if (!holCache.has(y)) holCache.set(y, holidays(y, st.region));
    return holCache.get(y)[d] || '';
  };

  const root = h('div', { class: 'cal' });
  let heads = null;
  let swipeFrom = null;

  const refresh = async () => {
    const [ev, tk] = await Promise.all([listEvents(), listTasks()]);
    st.events = ev;
    st.tasks = tk.filter((t) => !t.done);
    drawBody({ scroll: false });
  };

  const url = () => `#/kalender/${st.view}/${st.date}`;
  const sync = () => { try { history.replaceState(null, '', url()); } catch { /* nicht überall erlaubt */ } };

  const go = (view, date, { scroll = true } = {}) => {
    st.view = view;
    st.date = date;
    st.sel = date;
    sync();
    draw({ scroll });
  };
  const step = (dir) => go(st.view, stepDate(st.view, st.date, dir));
  const newEvent = (date = st.sel || st.date, start = '') => openEventForm({ date, start, classId: '', onSaved: refresh });

  // ----- Kopf
  function drawHead() {
    const t = titleOf(st.view, st.date);
    const bar = h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, t.main), t.sub ? h('span', { class: 'subtitle' }, t.sub) : null),
      h('button', { class: 'btn small', type: 'button', onclick: () => go(st.view, todayStr()) }, 'Heute'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Kalender-Einstellungen', onclick: () => openCalSettings({ st, onChanged: async () => { await reloadSettings(); await refresh(); } }) }, icon('settings')));
    const tools = h('div', { class: 'cal-tools' },
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'Ansicht' },
        VIEWS.map((v) => h('button', {
          class: 'seg', type: 'button', 'aria-pressed': String(st.view === v.key),
          onclick: async () => { await setCalSetting('view', v.key); go(v.key, st.sel || st.date); },
        }, v.label))),
      h('span', { class: 'cal-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': st.view === 'monat' ? 'Voriger Monat' : st.view === 'woche' ? 'Vorige Woche' : 'Voriger Tag', onclick: () => step(-1) }, icon('chevronLeft')),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': st.view === 'monat' ? 'Nächster Monat' : st.view === 'woche' ? 'Nächste Woche' : 'Nächster Tag', onclick: () => step(1) }, icon('chevronRight'))));
    heads = h('div', { class: 'cal-heads-host' });
    return h('div', { class: 'sticky-head cal-sticky', 'data-cat': 'kalender' }, bar, tools, heads);
  }

  const reloadSettings = async () => {
    const s = await calSettings();
    st.region = s.region;
    st.defRemind = s.remind;
    holCache.clear();
  };

  // ----- Inhalt
  let main = null;
  function drawBody({ scroll = false } = {}) {
    clearInterval(clock.timer);
    const y = window.scrollY;
    if (heads) clear(heads);
    if (!main) return;
    clear(main);
    if (st.view === 'monat') drawMonth();
    else drawTimeGrid(st.view === 'woche' ? Array.from({ length: 7 }, (_, i) => addDays(mondayOf(st.date), i)) : [st.date], scroll);
    if (!scroll) window.scrollTo(0, y);
    else if (st.view === 'monat') window.scrollTo(0, 0);
  }

  const tasksOn = (d) => st.tasks.filter((t) => t.due === d);

  function drawMonth() {
    const today = todayStr();
    const weeks = monthWeeks(st.date);
    const month = monthOf(st.date);
    const grid = h('div', { class: 'cal-month', role: 'grid', 'aria-label': `${MONTHS[month]} ${yearOf(st.date)}` },
      h('div', { class: 'cal-dow', role: 'row' }, h('span', { class: 'cal-kw' }, 'KW'), WEEKDAYS_MO.map((n, i) => h('span', { class: i >= 5 ? 'we' : '' }, n))),
      weeks.map((w) => h('div', { class: 'cal-week', role: 'row' },
        h('span', { class: 'cal-kw', 'aria-hidden': 'true' }, String(w.week)),
        w.days.map((d, i) => {
          const evs = eventsOn(st.events, d);
          const tks = tasksOn(d);
          const hol = holidayOf(d);
          const cls = ['cal-day', i >= 5 ? 'we' : '', monthOf(d) !== month ? 'out' : '', d === today ? 'today' : '', d === st.sel ? 'sel' : '', hol ? 'hol' : ''].filter(Boolean).join(' ');
          const label = `${deLongDate(d)}${hol ? `, ${hol}` : ''}, ${evs.length ? plural(evs.length, 'Termin', 'Termine') : 'keine Termine'}${tks.length ? `, ${plural(tks.length, 'Aufgabe', 'Aufgaben')}` : ''}`;
          const dots = [...evs.slice(0, 4).map((o) => h('span', { class: `dot c-${o.ev.color}` })), ...(tks.length && evs.length < 4 ? [h('span', { class: 'dot task' })] : [])];
          const pills = [
            ...(hol ? [h('span', { class: 'pill hol' }, hol)] : []),
            ...evs.slice(0, 3).map((o) => h('span', { class: `pill c-${o.ev.color}` }, o.allDay ? '' : h('b', {}, `${o.start} `), o.ev.title)),
            ...(tks.length ? [h('span', { class: 'pill task' }, plural(tks.length, 'Aufgabe', 'Aufgaben'))] : []),
          ];
          const more = evs.length - 3;
          return h('button', {
            class: cls, type: 'button', role: 'gridcell', 'aria-label': label, 'aria-selected': String(d === st.sel),
            onclick: () => {
              st.sel = d;
              const other = monthOf(d) !== month;
              if (other) st.date = d;
              sync();
              if (other) draw({ scroll: false }); else drawBody({ scroll: false });
            },
            ondblclick: () => go('tag', d),
          }, h('span', { class: 'cal-num' }, String(dayOf(d))),
          h('span', { class: 'cal-dots', 'aria-hidden': 'true' }, dots),
          h('span', { class: 'cal-pills', 'aria-hidden': 'true' }, pills.slice(0, 4), more > 0 ? h('span', { class: 'pill more' }, `+${more}`) : null));
        }))));
    main.append(grid, agenda(st.sel));
  }

  function agenda(d) {
    const evs = eventsOn(st.events, d);
    const tks = tasksOn(d);
    const hol = holidayOf(d);
    const nothing = !evs.length && !tks.length;
    return h('section', { class: 'cal-agenda', 'aria-label': 'Tagesübersicht' },
      h('header', { class: 'agenda-head' },
        h('h2', {}, deLongDate(d)),
        h('button', { class: 'link', type: 'button', onclick: () => go('tag', d) }, 'Tagesansicht')),
      hol ? h('p', { class: 'agenda-hol' }, hol) : null,
      evs.length
        ? h('ul', { class: 'agenda-list' }, evs.map((o) => h('li', {},
          h('button', { class: `agenda-ev c-${o.ev.color}`, type: 'button', onclick: () => openEventForm({ occ: o, onSaved: refresh }) },
            h('span', { class: 'agenda-time' }, o.allDay ? 'Ganztägig' : [h('b', {}, o.start), h('span', {}, o.end)]),
            h('span', { class: 'agenda-bar', 'aria-hidden': 'true' }),
            h('span', { class: 'agenda-text' },
              h('span', { class: 'agenda-title' }, o.ev.title, o.ev.repeat !== 'none' ? h('span', { class: 'agenda-rep', title: 'Wiederholt sich' }, icon('repeat', 14)) : null),
              h('span', { class: 'agenda-sub' }, [o.dayCount > 1 ? `Tag ${o.dayNo} von ${o.dayCount}` : '', o.ev.place, classNames.get(o.ev.classId)].filter(Boolean).join(' · ')))))))
        : null,
      tks.length ? h('ul', { class: 'task-list agenda-tasks' }, tks.map((t) => taskRow(t, classNames, { onChanged: refresh }))) : null,
      nothing ? h('p', { class: 'hint agenda-none' }, 'Keine Termine und Aufgaben an diesem Tag.') : null,
      h('div', { class: 'agenda-add' },
        h('button', { class: 'btn small', type: 'button', onclick: () => newEvent(d) }, icon('plus', 18), 'Termin'),
        h('button', { class: 'btn small', type: 'button', onclick: () => openTaskForm({ due: d, onSaved: refresh }) }, icon('plus', 18), 'Aufgabe')));
  }

  function drawTimeGrid(days, scroll) {
    const today = todayStr();
    const cols = `var(--gutter) repeat(${days.length}, minmax(0, 1fr))`;
    const per = days.map((d) => ({ d, evs: eventsOn(st.events, d), tks: tasksOn(d), hol: holidayOf(d) }));

    // Tageskopf und Ganztägiges liegen im festen Kopfbereich
    const headRow = h('div', { class: 'cal-heads', style: `grid-template-columns:${cols}` },
      h('span', { class: 'cal-kwcell' }, days.length > 1 ? `KW ${isoWeek(days[0])}` : ''),
      per.map((p) => h('button', {
        class: `cal-head${p.d === today ? ' today' : ''}${p.hol ? ' hol' : ''}${weekday(p.d) === 0 || weekday(p.d) === 6 ? ' we' : ''}`, type: 'button',
        'aria-label': `${deLongDate(p.d)}${p.hol ? `, ${p.hol}` : ''}`,
        onclick: () => (days.length > 1 ? go('tag', p.d) : null),
      }, h('span', { class: 'cal-hd-wd' }, WEEKDAYS_MO[(weekday(p.d) + 6) % 7]), h('span', { class: 'cal-hd-num' }, String(dayOf(p.d))))));
    const hasAllDay = per.some((p) => p.hol || p.tks.length || p.evs.some((o) => o.allDay));
    const allRow = hasAllDay
      ? h('div', { class: 'cal-allday', style: `grid-template-columns:${cols}` },
        h('span', { class: 'cal-kwcell', 'aria-hidden': 'true' }),
        per.map((p) => {
          const chips = [
            ...(p.hol ? [h('span', { class: 'chipbar hol', title: p.hol }, p.hol)] : []),
            ...p.evs.filter((o) => o.allDay).map((o) => h('button', { class: `chipbar c-${o.ev.color}`, type: 'button', onclick: () => openEventForm({ occ: o, onSaved: refresh }) }, o.ev.title)),
            // Mehrere Tage nebeneinander: die Spalten sind schmal, deshalb nur ein Zähler. Der Tag zeigt die Aufgaben ausgeschrieben.
            ...(days.length > 1
              ? (p.tks.length ? [h('button', { class: 'chipbar task', type: 'button', 'aria-label': plural(p.tks.length, 'Aufgabe', 'Aufgaben'), onclick: () => go('tag', p.d) }, icon('tasks', 12), String(p.tks.length))] : [])
              : p.tks.map((t) => h('button', { class: 'chipbar task', type: 'button', onclick: () => openTaskForm({ task: t, onSaved: refresh }) }, icon('tasks', 12), t.title))),
          ];
          const max = days.length > 1 ? 2 : 6;
          return h('div', { class: 'cal-allcell' }, chips.slice(0, max), chips.length > max ? h('button', { class: 'chipbar more', type: 'button', onclick: () => go('tag', p.d) }, `+${chips.length - max}`) : null);
        }))
      : null;
    heads.append(headRow, allRow);

    // Zeitraster
    const grid = h('div', { class: 'cal-grid', style: `grid-template-columns:${cols}` },
      h('div', { class: 'cal-hours', 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => h('span', { style: `top:${i * HOUR}px` }, i === 0 ? '' : `${i}:00`))),
      per.map((p) => {
        const col = h('div', { class: `cal-col${p.d === today ? ' today' : ''}`, 'data-date': p.d, role: 'group', 'aria-label': deLongDate(p.d) });
        col.addEventListener('click', (e) => {
          if (e.target !== col && !e.target.classList.contains('cal-now')) return;
          const y = e.clientY - col.getBoundingClientRect().top;
          const min = Math.min(22 * 60, Math.max(0, Math.floor((y / HOUR) * 2) * 30));
          newEvent(p.d, fromMinutes(min));
        });
        for (const { occ, lane, lanes } of layoutDay(p.evs)) {
          const top = (occ.startMin / 60) * HOUR;
          const height = Math.max(((occ.endMin - occ.startMin) / 60) * HOUR, 22);
          const o = occ;
          col.append(h('button', {
            class: `cal-ev c-${o.ev.color}${height < 34 ? ' short' : ''}`, type: 'button',
            style: `top:${top}px;height:${height - 1}px;left:calc(${(lane / lanes) * 100}% + 1px);width:calc(${100 / lanes}% - 3px)`,
            'aria-label': `${o.ev.title}, ${o.start} bis ${o.end} Uhr`,
            onclick: (e) => { e.stopPropagation(); openEventForm({ occ: o, onSaved: refresh }); },
          }, h('span', { class: 'ev-title' }, o.ev.title), height >= 34 ? h('span', { class: 'ev-time' }, `${o.start}–${o.end}`) : null,
          height >= 62 && days.length === 1 && (o.ev.place || classNames.get(o.ev.classId)) ? h('span', { class: 'ev-time' }, [o.ev.place, classNames.get(o.ev.classId)].filter(Boolean).join(' · ')) : null));
        }
        if (p.d === today) col.append(h('div', { class: 'cal-now', 'aria-hidden': 'true' }));
        return col;
      }));
    main.append(grid);

    const placeNow = () => {
      const now = new Date();
      for (const el of grid.querySelectorAll('.cal-now')) el.style.top = `${((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR}px`;
    };
    placeNow();
    clock.timer = setInterval(() => { if (!grid.isConnected) clearInterval(clock.timer); else placeNow(); }, 30000);

    if (scroll) {
      // Beginn der Ansicht: bei "heute" etwas vor der aktuellen Uhrzeit, sonst um 7 Uhr oder beim ersten Termin
      requestAnimationFrame(() => {
        const first = Math.min(...per.flatMap((p) => p.evs.filter((o) => !o.allDay).map((o) => o.startMin)), 24 * 60);
        const hasToday = days.includes(today);
        const hour = hasToday ? Math.max(0, new Date().getHours() - 1) : first < 24 * 60 ? Math.max(0, Math.floor(first / 60) - 1) : 7;
        const headH = document.querySelector('.cal-sticky')?.offsetHeight || 0;
        window.scrollTo(0, Math.max(0, grid.getBoundingClientRect().top + window.scrollY - headH + Math.min(hour, 17) * HOUR - 4));
      });
    } else if (st.view !== 'monat') {
      /* Scrollposition bleibt, wird in drawBody gesetzt */
    }
  }

  function draw({ scroll = true } = {}) {
    clear(root);
    const head = drawHead();
    main = h('main', { class: `cal-main ${st.view}` });
    root.append(head, main,
      h('button', { class: 'fab', type: 'button', 'aria-label': 'Neuer Termin', onclick: () => newEvent() }, icon('plus', 26)));
    drawBody({ scroll });
    const t = titleOf(st.view, st.date);
    document.title = `${t.main} – Kalender – Lehrertasche`;
  }

  // Wischen blättert (nur klar waagerechte Bewegungen)
  root.addEventListener('touchstart', (e) => { const t = e.touches[0]; swipeFrom = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!swipeFrom) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeFrom.x;
    const dy = t.clientY - swipeFrom.y;
    swipeFrom = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45 && !document.body.classList.contains('has-overlay')) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  const onPlan = () => { if (root.isConnected) refresh(); else plan.removeEventListener('plan', onPlan); };
  plan.addEventListener('plan', onPlan);

  clear(app);
  app.append(root);
  sync();
  draw({ scroll: true });
}

// ------------------------------------------------------------------ Einstellungen und Austausch (.ics)

async function readText(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Die Datei ist größer als 5 MB.');
  return file.text();
}

export function openCalSettings({ st, onChanged }) {
  const sh = openSheet({ title: 'Kalender' });
  const err = h('div');
  const region = h('select', { id: 'cal-region' },
    h('option', { value: 'de' }, 'Nur bundesweite Feiertage'),
    ...STATES.map((s) => h('option', { value: s.code }, s.name)),
    h('option', { value: 'none' }, 'Keine Feiertage anzeigen'));
  region.value = st.region;
  region.addEventListener('change', async () => { await setCalSetting('region', region.value); onChanged(); });
  const rem = h('select', { id: 'cal-rem' }, REMIND_TIMED.map((m) => h('option', { value: m === null ? 'none' : String(m) }, remindLabel(m, 'timed'))));
  rem.value = st.defRemind === null ? 'none' : String(st.defRemind);
  rem.addEventListener('change', async () => { await setCalSetting('remind', rem.value === 'none' ? null : Number(rem.value)); onChanged(); });

  const fileIn = h('input', { type: 'file', accept: '.ics,text/calendar', hidden: true, id: 'cal-file' });
  fileIn.addEventListener('change', async () => {
    err.replaceChildren();
    const file = fileIn.files && fileIn.files[0];
    fileIn.value = '';
    if (!file) return;
    try {
      const result = parseIcs(await readText(file), { newId: uid });
      const known = new Set((await listEvents()).map(eventKey));
      const fresh = result.events.filter((e) => !known.has(eventKey(e)));
      const dup = result.events.length - fresh.length;
      if (!result.events.length) {
        await infoDialog({ title: 'Nichts zu übernehmen', message: result.total ? 'Die Datei enthält keine Termine, die sich übernehmen lassen.' : 'In der Datei wurden keine Termine gefunden.' });
        return;
      }
      const lines = [`${plural(fresh.length, 'Termin wird', 'Termine werden')} übernommen.`];
      if (dup) lines.push(`${plural(dup, 'Termin ist', 'Termine sind')} schon vorhanden und wird übersprungen.`);
      if (result.simplified) lines.push(`${plural(result.simplified, 'Termin hat', 'Termine haben')} eine Wiederholung, die die App nicht kennt. Dort wird nur der erste Termin übernommen.`);
      if (result.skipped) lines.push(`${plural(result.skipped, 'Eintrag wird', 'Einträge werden')} ausgelassen (abgesagt, ohne Beginn oder einzeln verschoben).`);
      if (!fresh.length) { await infoDialog({ title: 'Schon alles vorhanden', message: lines.join(' ') }); return; }
      if (!(await confirmDialog({ title: 'Termine einlesen?', message: lines, confirmLabel: 'Übernehmen' }))) return;
      await db.batch(fresh.map((e) => ({ store: 'events', put: e })));
      toast(`${plural(fresh.length, 'Termin', 'Termine')} übernommen.`);
      onChanged();
      sh.close();
    } catch (e) {
      err.append(errorText(`Konnte die Datei nicht lesen: ${e.message}`));
    }
  });

  sh.body.append(
    field('Feiertage', region, 'Gesetzliche Feiertage. Schulferien stehen nicht fest und fehlen. Du kannst sie als Termin eintragen oder aus einer .ics-Datei einlesen.'),
    field('Erinnerung für neue Termine', rem),
    h('hr', { class: 'rule' }),
    h('h3', { class: 'sub-title' }, 'Austausch mit anderen Kalendern'),
    h('p', { class: 'hint' }, 'Es gibt keine automatische Verbindung zu Google Kalender oder anderen Diensten: Nichts verlässt dein Gerät, solange du nichts speicherst. Mit einer .ics-Datei übernimmst du Termine in beide Richtungen von Hand.'),
    h('button', {
      class: 'btn block', type: 'button',
      onclick: async () => {
        err.replaceChildren();
        try {
          const all = await listEvents();
          if (!all.length) { err.append(errorText('Es gibt noch keine Termine.')); return; }
          const names = new Map((await classOptions()).map((c) => [c.id, c.name]));
          const status = await shareIcs(all, 'Lehrertasche-Termine.ics', [...names].map(([id, name]) => ({ id, name })));
          if (status !== 'cancelled') toast('Termine gespeichert. Öffne die Datei oder importiere sie in Google Kalender (Einstellungen, Importieren & Exportieren).', { duration: 8000 });
        } catch (e) {
          err.append(errorText(`Konnte die Datei nicht erstellen: ${e.message}`));
        }
      },
    }, icon('download', 18), 'Alle Termine als .ics speichern'),
    h('button', { class: 'btn block', type: 'button', onclick: () => fileIn.click() }, icon('upload', 18), 'Termine aus .ics einlesen'),
    fileIn,
    h('p', { class: 'hint' }, 'Aus Google Kalender: calendar.google.com am Computer öffnen, Einstellungen, Importieren & Exportieren, Exportieren. Die ZIP-Datei entpacken und die gewünschte .ics-Datei hier einlesen. Das ist eine Momentaufnahme und gleicht sich nicht von selbst ab.'),
    err,
  );
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
  return sh;
}

