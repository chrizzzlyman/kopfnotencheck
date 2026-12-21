// Startmenü: oben die Klasse wählen, darunter die Bereiche. Dazu "Heute" (Termine und Aufgaben) und die offenen Hausaufgaben.

import { h, clear, plural } from '../util.js';
import { listClasses, lastBackupAt, listOpenHomework, pickActiveClass, setActiveClass } from '../state.js';
import { summaryByClass } from '../lzk.js';
import { icon, sameRoute } from '../ui.js';
import { setOrigin } from '../nav.js';
import { openBackupSheet, openPrivacySheet } from './backup.js';
import { homeworkOverview } from './homework.js';
import { openRemindersSheet } from './reminders.js';
import { openScreenSheet } from './screen.js';
import { openLockSheet, showLock } from './lock.js';
import { emptyState } from './classes.js';
import { taskRow } from './tasks.js';
import { isLockEnabled } from '../lock.js';
import { listEvents, listTasks, eventsOn, nextEvent, taskBucket, sortTasks, plan } from '../plan.js';
import { todayStr, relativeDay, deLongDate, holidayName } from '../dates.js';
import * as db from '../db.js';

const BACKUP_REMINDER_DAYS = 14;
const HW_PREVIEW = 5; // so viele offene Hausaufgaben stehen direkt im Startmenü

export async function renderStart(app, isCurrent = sameRoute()) {
  const here = location.hash;
  const [classes, last, openHw, lzkSum, events, tasks, region, vaultSetUp] = await Promise.all([
    listClasses(), lastBackupAt(), listOpenHomework(), summaryByClass(), listEvents(), listTasks(), db.metaGet('cal:region', 'de'), db.get('vault', 'meta'),
  ]);
  if (!isCurrent()) return;
  const active = await pickActiveClass(classes);
  if (!isCurrent()) return;
  const hasData = classes.some((c) => c.obsCount > 0);
  const stale = hasData && (!last || Date.now() - last > BACKUP_REMINDER_DAYS * 86400000);
  clear(app);

  const rerender = () => (location.hash === here ? renderStart(app) : undefined); // nicht über eine andere Seite zeichnen
  const today = todayStr();
  const classNames = new Map(classes.map((c) => [c.id, c.name]));

  // ----- Heute
  const todays = eventsOn(events, today);
  const open = tasks.filter((t) => !t.done);
  const dueNow = sortTasks(open.filter((t) => ['overdue', 'today'].includes(taskBucket(t, today))));
  const holiday = holidayName(today, region);
  const todayCard = todays.length || dueNow.length || holiday
    ? h('section', { class: 'today-card', 'aria-label': 'Heute' },
      h('header', { class: 'today-head' }, h('div', {}, h('h2', {}, 'Heute'), h('span', { class: 'subtitle' }, deLongDate(today))), h('a', { class: 'link', href: '#/kalender' }, 'Kalender')),
      holiday ? h('p', { class: 'agenda-hol' }, holiday) : null,
      todays.length
        ? h('ul', { class: 'agenda-list' }, todays.slice(0, 5).map((o) => h('li', {},
          h('a', { class: `agenda-ev c-${o.ev.color}`, href: `#/kalender/tag/${today}` },
            h('span', { class: 'agenda-time' }, o.allDay ? 'Ganztägig' : [h('b', {}, o.start), h('span', {}, o.end)]),
            h('span', { class: 'agenda-bar', 'aria-hidden': 'true' }),
            h('span', { class: 'agenda-text' },
              h('span', { class: 'agenda-title' }, o.ev.title),
              h('span', { class: 'agenda-sub' }, [o.ev.place, classNames.get(o.ev.classId)].filter(Boolean).join(' · ')))))))
        : null,
      todays.length > 5 ? h('a', { class: 'link', href: `#/kalender/tag/${today}` }, `Alle ${todays.length} Termine`) : null,
      dueNow.length ? h('ul', { class: 'task-list agenda-tasks' }, dueNow.slice(0, 5).map((t) => taskRow(t, classNames, { onChanged: rerender, today }))) : null,
      dueNow.length > 5 ? h('a', { class: 'link', href: '#/aufgaben' }, `Alle ${dueNow.length} Aufgaben`) : null)
    : null;

  // ----- Klassenwahl
  const chooser = classes.length
    ? h('div', { class: 'class-chooser', role: 'group', 'aria-label': 'Klasse wählen' },
      h('div', { class: 'class-chips' },
        classes.map((c) => h('button', {
          class: 'chip', type: 'button', 'aria-pressed': String(active && c.id === active.id),
          onclick: async () => { await setActiveClass(c.id); rerender(); },
        }, c.name)),
        h('a', { class: 'chip ghost', href: '#/klassen', onclick: () => setOrigin(null) }, icon('users', 18), 'Klassen')))
    : null;

  // ----- Kacheln der Klasse
  let classMenu = null;
  if (active) {
    const base = `#/c/${active.id}`;
    const hwOpen = openHw.filter((r) => r.cls.id === active.id).length;
    const sum = lzkSum.get(active.id);
    const go = () => setOrigin('start');
    classMenu = h('nav', { class: 'menu', 'aria-label': `Bereiche der Klasse ${active.name}` },
      tile('observe', base, 'observe', 'Kopfnoten beobachten', plural(active.studentCount, 'Kind', 'Kinder'), false, go),
      tile('homework', `${base}/hausaufgaben`, 'book', 'Hausaufgaben', hwOpen ? `${hwOpen} offen` : 'Nichts offen', hwOpen > 0, go),
      tile('handin', `${base}/abgabe`, 'clipboard', 'Abgabelisten',
        !sum ? 'Noch keine Liste' : sum.incomplete ? `${sum.incomplete} unvollständig` : `${plural(sum.lists, 'Liste', 'Listen')}, alle vollständig`, !!(sum && sum.incomplete > 0), go),
      tile('grades', `${base}/noten`, 'grades', 'Noten', vaultSetUp ? 'Mit Passwort geschützt' : 'Noch nicht eingerichtet', false, go));
  }

  // ----- Kalender und Aufgaben (ohne Klasse)
  const next = nextEvent(events);
  const nextText = next
    ? `${next.date === today ? (next.allDay ? 'Heute' : `Heute ${next.start}`) : `${relativeDay(next.date, today)}${next.allDay ? '' : ` ${next.start}`}`} · ${next.ev.title}`
    : 'Keine Termine in Sicht';
  const overdue = open.filter((t) => taskBucket(t, today) === 'overdue').length;
  const planMenu = h('nav', { class: 'menu', 'aria-label': 'Planung' },
    tile('calendar', '#/kalender', 'calendar', 'Kalender', nextText, !!(next && next.date === today)),
    tile('tasks', '#/aufgaben', 'tasks', 'Aufgaben',
      !open.length ? 'Nichts offen' : overdue ? `${open.length} offen, ${overdue} überfällig` : `${open.length} offen`, overdue > 0));

  app.append(
    h('header', { class: 'topbar' },
      h('img', { class: 'app-logo', src: 'icons/icon-192.png', alt: '', width: 34, height: 34 }),
      h('h1', { class: 'title app-title' }, 'Lehrertasche'),
      isLockEnabled()
        ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Jetzt sperren', onclick: () => showLock() }, icon('lock'))
        : null,
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Erinnerungen', onclick: () => openRemindersSheet() }, icon('bell')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Sichern und wiederherstellen', onclick: () => openBackupSheet({ onChanged: rerender }) }, icon('download')),
    ),
    h('main', { class: 'page' },
      stale
        ? h('div', { class: 'banner' },
            h('p', {}, last ? 'Deine letzte Sicherung ist älter als zwei Wochen.' : 'Du hast noch keine Sicherung erstellt.'),
            h('button', { class: 'btn small', type: 'button', onclick: () => openBackupSheet({ onChanged: rerender }) }, 'Jetzt sichern'))
        : null,
      todayCard,
      chooser,
      classMenu,
      planMenu,
      classes.length
        ? homeworkOverview(openHw, { onChanged: rerender, limit: HW_PREVIEW, moreHref: '#/hausaufgaben', emptyText: 'Keine offenen Hausaufgaben.' })
        : emptyState(),
      h('footer', { class: 'home-foot' },
        h('button', { class: 'link', type: 'button', onclick: () => openBackupSheet({ onChanged: rerender }) }, 'Sichern und wiederherstellen'),
        h('button', { class: 'link', type: 'button', onclick: () => openRemindersSheet() }, 'Erinnerungen'),
        h('button', { class: 'link', type: 'button', onclick: () => openScreenSheet() }, 'Bildschirm'),
        h('button', { class: 'link', type: 'button', onclick: () => openLockSheet({ onChanged: rerender, onLockNow: () => showLock() }) }, 'Code-Schutz'),
        h('button', { class: 'link', type: 'button', onclick: () => openPrivacySheet() }, 'Datenschutz'),
      ),
    ),
  );

  // Änderungen an Terminen und Aufgaben (z. B. aus einem Dialog) bauen das Startmenü neu auf
  if (planHandler) plan.removeEventListener('plan', planHandler);
  planHandler = () => { if (app.querySelector('.home-foot')) rerender(); };
  plan.addEventListener('plan', planHandler, { once: true });
}

let planHandler = null;

/** Eine große Kachel. attention: der Status ist wichtig (z. B. es ist etwas offen). */
function tile(kind, href, iconName, title, status, attention = false, onGo = null) {
  return h('a', { class: `menu-tile ${kind}`, href, onclick: onGo ? () => onGo() : null },
    h('span', { class: 'menu-ico', 'aria-hidden': 'true' }, icon(iconName, 30)),
    h('span', { class: 'menu-text' },
      h('span', { class: 'menu-title' }, title),
      h('span', { class: `menu-status${attention ? ' attention' : ''}` }, status)),
    h('span', { class: 'menu-go', 'aria-hidden': 'true' }, icon('chevronRight', 22)),
  );
}
