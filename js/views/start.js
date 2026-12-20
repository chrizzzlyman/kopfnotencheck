// Startmenü: Bereich wählen (Kopfnoten beobachten, Hausaufgaben, Abgabelisten). Darunter die offenen Hausaufgaben.

import { h, clear, plural } from '../util.js';
import { listClasses, lastBackupAt, listOpenHomework } from '../state.js';
import { summaryByClass } from '../lzk.js';
import { icon } from '../ui.js';
import { openBackupSheet, openPrivacySheet } from './backup.js';
import { homeworkOverview } from './homework.js';
import { openRemindersSheet } from './reminders.js';
import { openLockSheet, showLock } from './lock.js';
import { emptyState } from './classes.js';
import { isLockEnabled } from '../lock.js';

const BACKUP_REMINDER_DAYS = 14;
const HW_PREVIEW = 5; // so viele offene Hausaufgaben stehen direkt im Startmenü

export async function renderStart(app, isCurrent = () => true) {
  const [classes, last, openHw, lzkSum] = await Promise.all([listClasses(), lastBackupAt(), listOpenHomework(), summaryByClass()]);
  if (!isCurrent()) return;
  const hasData = classes.some((c) => c.obsCount > 0);
  const stale = hasData && (!last || Date.now() - last > BACKUP_REMINDER_DAYS * 86400000);
  clear(app);

  const rerender = () => renderStart(app);

  let lists = 0;
  let incomplete = 0;
  for (const c of classes) {
    const sum = lzkSum.get(c.id);
    if (sum) { lists += sum.lists; incomplete += sum.incomplete; }
  }

  const menu = classes.length
    ? h('nav', { class: 'menu', 'aria-label': 'Bereiche' },
        tile('observe', '#/klassen', 'observe', 'Kopfnoten beobachten', plural(classes.length, 'Klasse', 'Klassen')),
        tile('homework', '#/hausaufgaben', 'book', 'Hausaufgaben', openHw.length ? `${openHw.length} offen` : 'Nichts offen', openHw.length > 0),
        tile('handin', '#/abgabe', 'clipboard', 'Abgabelisten',
          !lists ? 'Noch keine Liste' : incomplete ? `${incomplete} unvollständig` : `${plural(lists, 'Liste', 'Listen')}, alle vollständig`, incomplete > 0))
    : null;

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
      menu,
      classes.length
        ? homeworkOverview(openHw, { onChanged: rerender, limit: HW_PREVIEW, moreHref: '#/hausaufgaben', emptyText: 'Keine offenen Hausaufgaben.' })
        : emptyState(),
      h('footer', { class: 'home-foot' },
        h('button', { class: 'link', type: 'button', onclick: () => openBackupSheet({ onChanged: rerender }) }, 'Sichern und wiederherstellen'),
        h('button', { class: 'link', type: 'button', onclick: () => openRemindersSheet() }, 'Erinnerungen'),
        h('button', { class: 'link', type: 'button', onclick: () => openLockSheet({ onChanged: rerender, onLockNow: () => showLock() }) }, 'Code-Schutz'),
        h('button', { class: 'link', type: 'button', onclick: () => openPrivacySheet() }, 'Datenschutz'),
      ),
    ),
  );
}

/** Eine große Kachel. attention: der Status ist wichtig (z. B. es ist etwas offen). */
function tile(kind, href, iconName, title, status, attention = false) {
  return h('a', { class: `menu-tile ${kind}`, href },
    h('span', { class: 'menu-ico', 'aria-hidden': 'true' }, icon(iconName, 30)),
    h('span', { class: 'menu-text' },
      h('span', { class: 'menu-title' }, title),
      h('span', { class: `menu-status${attention ? ' attention' : ''}` }, status)),
    h('span', { class: 'menu-go', 'aria-hidden': 'true' }, icon('chevronRight', 22)),
  );
}
