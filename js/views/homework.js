// Offene Hausaufgaben über alle Klassen: Liste für das Startmenü und eigene Seite "Hausaufgaben".
// Ein Tipp auf ✓ markiert eine Hausaufgabe als nachgeholt.

import { h, clear, deLongDateTime, ageText, dayDiff, plural } from '../util.js';
import { setHomeworkDone, listOpenHomework, listClasses } from '../state.js';
import { icon, toast, buzz, sameRoute } from '../ui.js';

const OLD_DAYS = 7;

/**
 * rows: Ergebnis von listOpenHomework(). onChanged() baut die Ansicht neu auf.
 * limit: zeigt höchstens so viele Einträge und dann den Link moreHref ("Alle n anzeigen").
 * emptyText: Text, wenn nichts offen ist (ohne Text wird bei leerer Liste nichts angezeigt).
 */
export function homeworkOverview(rows, { onChanged = () => {}, limit = Infinity, moreHref = null, emptyText = null } = {}) {
  if (!rows.length && !emptyText) return null;
  const shown = rows.slice(0, limit);

  const done = async (row) => {
    const name = row.student.name;
    buzz(10);
    try {
      await setHomeworkDone(row.obs.id, true);
    } catch (e) {
      toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
      return;
    }
    onChanged();
    toast(h('span', {}, h('strong', {}, name), ': Hausaufgabe nachgeholt'), {
      action: 'Rückgängig',
      onAction: async () => {
        try {
          await setHomeworkDone(row.obs.id, false);
        } catch (e) {
          toast(`Fehler: ${e.message}`, { kind: 'error' });
        }
        onChanged();
      },
    });
  };

  const list = h('ul', { class: 'hw-list' },
    shown.map((row) => {
      const days = dayDiff(row.obs.ts);
      return h('li', { class: 'hw-row' },
        h('div', { class: 'hw-main' },
          h('div', { class: 'hw-who' },
            h('span', { class: 'hw-name' }, row.student.name),
            h('a', { class: 'hw-class', href: `#/c/${row.cls.id}` }, row.cls.name)),
          h('div', { class: 'hw-meta' },
            h('span', { class: 'hw-when' }, `Vergessen am ${deLongDateTime(row.obs.ts)}`),
            h('span', { class: `hw-age${days >= OLD_DAYS ? ' old' : ''}` }, days >= OLD_DAYS ? `seit ${days} Tagen offen` : `offen, ${ageText(row.obs.ts)}`)),
        ),
        h('button', {
          class: 'hw-done',
          type: 'button',
          'aria-label': `${row.student.name}, ${row.cls.name}: Hausaufgabe nachgeholt`,
          onclick: () => done(row),
        }, icon('check', 24), h('span', {}, 'Nachgeholt')),
      );
    }),
  );

  return h('section', { class: `hw-overview${rows.length ? '' : ' none'}`, 'aria-labelledby': 'hw-title' },
    h('div', { class: 'hw-head' },
      h('h2', { id: 'hw-title' }, 'Offene Hausaufgaben'),
      h('span', { class: 'hw-count', 'aria-label': plural(rows.length, 'offene Hausaufgabe', 'offene Hausaufgaben') }, String(rows.length)),
    ),
    rows.length ? list : h('p', { class: 'hw-empty' }, icon('check', 20), emptyText),
    moreHref && rows.length > limit
      ? h('a', { class: 'link hw-more', href: moreHref }, `Alle ${rows.length} anzeigen`)
      : null,
  );
}

// ---------------------------------------------------------------- Seite "Hausaufgaben"

let pageFilter = null; // classId oder null (alle Klassen); bleibt beim Neuaufbau erhalten

export async function renderHomeworkPage(app, isCurrent = sameRoute()) {
  const here = location.hash;
  const [rows, classes] = await Promise.all([listOpenHomework(), listClasses()]);
  if (!isCurrent()) return;
  const rerender = () => (location.hash === here ? renderHomeworkPage(app) : undefined);

  const perClass = new Map();
  for (const r of rows) perClass.set(r.cls.id, (perClass.get(r.cls.id) || 0) + 1);
  if (pageFilter && !perClass.has(pageFilter)) pageFilter = null; // dort ist nichts mehr offen
  const filtered = pageFilter ? rows.filter((r) => r.cls.id === pageFilter) : rows;

  const header = h('header', { class: 'topbar' },
    h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
    h('div', { class: 'title-block' },
      h('h1', { class: 'title' }, 'Hausaufgaben'),
      h('span', { class: 'subtitle' }, rows.length ? `${rows.length} offen` : 'Nichts offen')),
  );

  let filterBox = null;
  if (perClass.size > 1) {
    const withOpen = classes.filter((c) => perClass.has(c.id));
    const seg = (label, id, n) => h('button', {
      class: 'seg', type: 'button', 'aria-pressed': String(pageFilter === id),
      onclick: () => { pageFilter = id; rerender(); },
    }, `${label} (${n})`);
    filterBox = h('div', { class: 'segmented hw-filter', role: 'group', 'aria-label': 'Klasse' },
      seg('Alle Klassen', null, rows.length),
      withOpen.map((c) => seg(c.name, c.id, perClass.get(c.id))));
  }

  const record = classes.length
    ? h('section', { class: 'hw-record', 'aria-labelledby': 'hw-rec-title' },
        h('h2', { id: 'hw-rec-title' }, 'Vergessene Hausaufgabe eintragen'),
        h('ul', { class: 'class-list' },
          classes.map((c) => h('li', {},
            h('a', { class: 'class-card', href: `#/c/${c.id}/hausaufgaben` },
              h('span', { class: 'class-name' }, c.name),
              h('span', { class: 'class-meta' }, perClass.has(c.id) ? `${perClass.get(c.id)} offen` : 'Nichts offen'))))))
    : null;

  clear(app);
  app.append(header, h('main', { class: 'page' },
    filterBox,
    homeworkOverview(filtered, { onChanged: rerender, emptyText: classes.length ? 'Alle Hausaufgaben sind nachgeholt.' : 'Lege zuerst eine Klasse an.' }),
    record,
    classes.length ? null : h('a', { class: 'btn primary big', href: '#/klassen' }, icon('plus', 20), 'Zur Klassenliste'),
  ));
}
