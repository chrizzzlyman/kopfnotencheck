// Abgabelisten für Lernzielkontrollen: Übersicht je Klasse und Liste mit einem Tipp pro Kind.

import { h, clear, deDate, deShortDateTime, plural, todayIso } from '../util.js';
import { S, listClasses } from '../state.js';
import { listLzk, getLzk, createLzk, updateLzk, removeLzk, withHanded, saveLzk, lzkStats, summaryByClass } from '../lzk.js';
import { getOrigin } from '../nav.js';
import { icon, openSheet, field, errorText, toast, confirmDialog, buzz, sameRoute } from '../ui.js';

const base = () => `#/c/${S.cls.id}/abgabe`;

const bar = (done, total) =>
  h('span', { class: 'lzk-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${total ? Math.round((done / total) * 100) : 0}%` } }));

/** Dialog zum Anlegen und Bearbeiten. onSaved(lzk) wird nach dem Speichern aufgerufen. */
function openLzkForm({ lzk = null, onSaved, onDelete = null }) {
  const sh = openSheet({ title: lzk ? 'Abgabeliste bearbeiten' : 'Neue Abgabeliste' });
  const title = h('input', { type: 'text', value: lzk ? lzk.title : '', placeholder: 'z. B. LZK 3 Bruchrechnung', autocomplete: 'off', maxLength: 80 });
  const date = h('input', { type: 'date', value: lzk ? lzk.date : todayIso() });
  const err = h('div');
  sh.body.append(
    field('Name der Lernzielkontrolle', title),
    field('Datum der Kontrolle', date),
    err,
  );
  if (onDelete) {
    sh.body.append(
      h('div', { class: 'section-gap' }),
      h('button', { class: 'btn danger-outline block', type: 'button', onclick: () => { sh.close(); onDelete(); } }, icon('trash', 18), 'Abgabeliste löschen'),
    );
  }
  const save = async () => {
    err.replaceChildren();
    if (!title.value.trim()) {
      err.append(errorText('Gib der Lernzielkontrolle einen Namen.'));
      title.focus();
      return;
    }
    try {
      const saved = lzk
        ? await updateLzk(lzk, { title: title.value, date: date.value })
        : await createLzk({ classId: S.cls.id, title: title.value, date: date.value });
      sh.close();
      onSaved(saved);
    } catch (e) {
      err.append(errorText(`Speichern fehlgeschlagen: ${e.message}`));
    }
  };
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
    h('button', { class: 'btn primary', type: 'button', onclick: save }, lzk ? 'Speichern' : 'Anlegen'),
  );
  title.focus({ preventScroll: true });
  return sh;
}

// ---------------------------------------------------------------- Klasse wählen (aus dem Startmenü)

export async function renderLzkClasses(app, isCurrent = sameRoute()) {
  const [classes, sums] = await Promise.all([listClasses(), summaryByClass()]);
  if (!isCurrent()) return;
  const header = h('header', { class: 'topbar' },
    h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
    h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Abgabelisten'), h('span', { class: 'subtitle' }, 'Klasse wählen')));
  const content = classes.length
    ? h('ul', { class: 'class-list' },
        classes.map((c) => {
          const sum = sums.get(c.id);
          return h('li', {},
            h('a', { class: 'class-card', href: `#/c/${c.id}/abgabe` },
              h('span', { class: 'class-name' }, c.name),
              h('span', { class: 'lzk-line' },
                h('span', { class: 'class-meta' }, sum ? plural(sum.lists, 'Liste', 'Listen') : 'Noch keine Liste'),
                sum
                  ? (sum.incomplete
                      ? h('span', { class: 'chip-state warn' }, `${sum.incomplete} unvollständig`)
                      : h('span', { class: 'chip-state ok' }, icon('check', 16), 'Alle vollständig'))
                  : null)));
        }))
    : h('section', { class: 'empty' },
        h('div', { class: 'empty-mark lzk-mark', 'aria-hidden': 'true' }, icon('clipboard', 56)),
        h('h2', {}, 'Noch keine Klasse'),
        h('p', {}, 'Abgabelisten gehören zu einer Klasse. Lege zuerst eine Klasse an.'),
        h('a', { class: 'btn primary big', href: '#/klassen' }, icon('plus', 20), 'Zur Klassenliste'));
  clear(app);
  app.append(header, h('main', { class: 'page' }, content));
}

// ---------------------------------------------------------------- Übersicht

export async function renderLzkList(app, isCurrent = sameRoute()) {
  const cls = S.cls;
  const lists = await listLzk(cls.id);
  if (!isCurrent()) return;
  const open = () => openLzkForm({ onSaved: (l) => { location.hash = `${base()}/${l.id}`; } });

  const header = h('header', { class: 'topbar' },
    getOrigin() === 'abgabe'
      ? h('a', { class: 'icon-btn', href: '#/abgabe', 'aria-label': 'Zu den Abgabelisten aller Klassen' }, icon('back'))
      : getOrigin() === 'start'
        ? h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back'))
        : h('a', { class: 'icon-btn', href: `#/c/${cls.id}`, 'aria-label': 'Zurück zur Klasse' }, icon('back')),
    h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Abgabelisten'), h('span', { class: 'subtitle' }, cls.name)),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Neue Abgabeliste', onclick: open }, icon('plus')),
  );

  let content;
  if (!lists.length) {
    content = h('section', { class: 'empty' },
      h('div', { class: 'empty-mark lzk-mark', 'aria-hidden': 'true' }, icon('clipboard', 56)),
      h('h2', {}, 'Noch keine Abgabeliste'),
      h('p', {}, 'Lege für jede Lernzielkontrolle eine Liste an. Beim Einsammeln tippst du bei jedem Kind auf den Namen. So siehst du sofort, wer noch fehlt.'),
      h('button', { class: 'btn primary big', type: 'button', onclick: open }, icon('plus', 20), 'Abgabeliste anlegen'));
  } else {
    content = h('div', { class: 'lzk-wrap' },
      h('ul', { class: 'class-list' },
        lists.map((l) => {
          const st = lzkStats(l, S.students);
          const complete = st.total > 0 && st.missing.length === 0;
          return h('li', {},
            h('a', { class: 'class-card lzk-card', href: `${base()}/${l.id}` },
              h('span', { class: 'class-name' }, l.title),
              h('span', { class: 'class-meta' }, l.date ? `Kontrolle am ${deDate(l.date)}` : 'Ohne Datum'),
              bar(st.done, st.total),
              h('span', { class: 'lzk-line' },
                h('span', {}, `${st.done} von ${plural(st.total, 'Kind', 'Kindern')} abgegeben`),
                complete
                  ? h('span', { class: 'chip-state ok' }, icon('check', 16), 'Vollständig')
                  : h('span', { class: 'chip-state warn' }, `${st.missing.length} fehlen`))));
        })),
      h('button', { class: 'btn primary big', type: 'button', onclick: open }, icon('plus', 20), 'Abgabeliste anlegen'));
  }
  clear(app);
  app.append(header, h('main', { class: 'page' }, content));
}

// ---------------------------------------------------------------- Liste

export async function renderLzkDetail(app, lzkId, isCurrent = sameRoute()) {
  const cls = S.cls;
  let lzk = await getLzk(lzkId);
  if (!isCurrent()) return;
  if (!lzk || lzk.classId !== cls.id) {
    location.replace(base());
    return;
  }
  let onlyMissing = false;

  const titleEl = h('h1', { class: 'title' }, lzk.title);
  const subEl = h('span', { class: 'subtitle' });
  const summary = h('section', { class: 'panel lzk-summary', 'aria-live': 'polite' });
  const filterBox = h('div', { class: 'segmented', role: 'group', 'aria-label': 'Anzeige' });
  const rows = h('ul', { class: 'lzk-rows' });

  const header = h('header', { class: 'topbar' },
    h('a', { class: 'icon-btn', href: base(), 'aria-label': 'Zurück zu den Abgabelisten' }, icon('back')),
    h('div', { class: 'title-block' }, titleEl, subEl),
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Abgabeliste bearbeiten', onclick: edit }, icon('edit')),
  );

  function edit() {
    openLzkForm({
      lzk,
      onSaved: (next) => { lzk = next; paintHead(); paintSummary(); },
      onDelete: async () => {
        const ok = await confirmDialog({
          title: 'Abgabeliste löschen?',
          message: `„${lzk.title}“ wird mit den Angaben, wer abgegeben hat, gelöscht. Das lässt sich nicht rückgängig machen.`,
          confirmLabel: 'Löschen',
          danger: true,
        });
        if (!ok) return;
        try {
          await removeLzk(lzk.id);
          location.hash = base();
        } catch (e) {
          toast(`Löschen fehlgeschlagen: ${e.message}`, { kind: 'error' });
        }
      },
    });
  }

  function paintHead() {
    titleEl.textContent = lzk.title;
    subEl.textContent = `${lzk.date ? `Kontrolle am ${deDate(lzk.date)}, ` : ''}${cls.name}`;
    document.title = `${lzk.title} – ${cls.name} – Lehrertasche`;
  }

  function paintSummary() {
    const st = lzkStats(lzk, S.students);
    clear(summary);
    summary.append(
      h('p', { class: 'lzk-count' }, h('strong', {}, String(st.done)), ` von ${st.total} abgegeben`),
      bar(st.done, st.total),
      st.total === 0
        ? h('p', { class: 'hint' }, 'Diese Klasse hat noch keine Kinder.')
        : st.missing.length
          ? h('p', { class: 'lzk-missing' }, h('strong', {}, `${plural(st.missing.length, 'Kind fehlt', 'Kinder fehlen')}: `), st.missing.map((s) => s.name).join(', '))
          : h('p', { class: 'lzk-missing ok' }, icon('check', 18), 'Alle haben abgegeben.'),
    );
    clear(filterBox);
    for (const [flag, label] of [[false, 'Alle Kinder'], [true, `Nur fehlende (${st.missing.length})`]]) {
      filterBox.append(h('button', {
        class: 'seg', type: 'button', 'aria-pressed': String(onlyMissing === flag),
        onclick: () => { onlyMissing = flag; paintSummary(); paintRows(); },
      }, label));
    }
  }

  async function toggle(student) {
    const was = student.id in lzk.handed;
    buzz(8);
    lzk = withHanded(lzk, student.id, !was);
    paintSummary();
    paintRows(student.id);
    try {
      await saveLzk(lzk);
    } catch (e) {
      lzk = withHanded(lzk, student.id, was, lzk.handed[student.id] || Date.now());
      paintSummary();
      paintRows(student.id);
      toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
    }
  }

  function paintRows(focusId = null) {
    clear(rows);
    const list = S.students.filter((s) => !onlyMissing || !(s.id in lzk.handed));
    if (!list.length) {
      rows.append(h('li', { class: 'hint lzk-none' }, onlyMissing ? 'Niemand fehlt mehr.' : 'Diese Klasse hat noch keine Kinder.'));
      return;
    }
    for (const s of list) {
      const ts = lzk.handed[s.id];
      const done = ts !== undefined;
      const btn = h('button', {
        class: `lzk-row${done ? ' done' : ''}${done && s.id === focusId ? ' just' : ''}`,
        type: 'button',
        role: 'checkbox',
        'aria-checked': String(done),
        'aria-label': `${s.name}, ${done ? `abgegeben am ${deShortDateTime(ts)}` : 'noch nicht abgegeben'}`,
        onclick: () => toggle(s),
      },
      h('span', { class: 'lzk-box', 'aria-hidden': 'true' }, done ? icon('check', 22) : null),
      h('span', { class: 'lzk-name' }, s.name),
      h('span', { class: 'lzk-state' }, done ? `abgegeben ${deShortDateTime(ts)}` : 'fehlt'));
      rows.append(h('li', {}, btn));
      if (s.id === focusId) btn.focus({ preventScroll: true });
    }
  }

  clear(app);
  app.append(header, h('main', { class: 'page' }, summary, filterBox, rows));
  paintHead();
  paintSummary();
  paintRows();
}
