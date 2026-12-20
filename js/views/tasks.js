// Aufgabenliste (To-do): schnell anlegen, nach Fälligkeit geordnet, abhaken, mit Erinnerung.

import { h, clear, plural, collator } from '../util.js';
import { icon, openSheet, field, errorText, toast, confirmDialog, buzz, sameRoute } from '../ui.js';
import * as db from '../db.js';
import {
  REMIND_TASK, remindLabel, listTasks, saveTask, deleteTask, setTaskDone, clearDoneTasks, taskBucket, sortTasks, plan,
} from '../plan.js';
import { addDays, todayStr, relativeDay } from '../dates.js';
import { ensureReminderPermission } from '../reminders.js';

const BUCKETS = [
  { key: 'overdue', title: 'Überfällig' },
  { key: 'today', title: 'Heute' },
  { key: 'week', title: 'Nächste 7 Tage' },
  { key: 'later', title: 'Später' },
  { key: 'nodate', title: 'Ohne Datum' },
];
const FILTER_KEY = 'tasks:filter';

async function loadClasses() {
  return (await db.getAll('classes')).sort((a, b) => collator.compare(a.name, b.name));
}

/** Kurze Zeile unter dem Titel: Fälligkeit, Uhrzeit, Klasse. */
export function taskMeta(t, classNames, today = todayStr()) {
  const parts = [];
  if (t.due) parts.push(`${relativeDay(t.due, today)}${t.dueTime ? `, ${t.dueTime} Uhr` : ''}`);
  const cls = t.classId && classNames.get(t.classId);
  if (cls) parts.push(cls);
  return parts;
}

/** Formular für eine Aufgabe (neu oder ändern). */
export async function openTaskForm({ task = null, due = '', classId = '', onSaved = () => {} } = {}) {
  const classes = await loadClasses();
  const sh = openSheet({ title: task ? 'Aufgabe bearbeiten' : 'Neue Aufgabe' });
  const err = h('div');
  const title = h('input', { type: 'text', id: 'tk-title', value: task ? task.title : '', maxLength: 200, autocomplete: 'off', placeholder: 'z. B. Arbeiten korrigieren' });
  const dueIn = h('input', { type: 'date', id: 'tk-due', value: task ? task.due : due });
  const timeIn = h('input', { type: 'time', id: 'tk-time', value: task ? task.dueTime : '' });
  const cls = h('select', { id: 'tk-class' }, h('option', { value: '' }, 'Keine Klasse'), ...classes.map((c) => h('option', { value: c.id }, c.name)));
  cls.value = task && classes.some((c) => c.id === task.classId) ? task.classId : classes.some((c) => c.id === classId) ? classId : '';
  const important = h('input', { type: 'checkbox', id: 'tk-imp', checked: !!(task && task.important) });
  const notes = h('textarea', { rows: 3, id: 'tk-notes', maxLength: 2000, placeholder: 'Notizen' });
  notes.value = task ? task.notes : '';
  const remind = h('select', { id: 'tk-remind' }, REMIND_TASK.map((m) => h('option', { value: m === null ? 'none' : String(m) }, remindLabel(m, 'task'))));
  remind.value = task && task.remind !== null ? String(task.remind) : 'none';
  const remindField = field('Erinnerung', remind, 'Braucht ein Fälligkeitsdatum. Die Mitteilung zeigt den Titel der Aufgabe, keine Namen von Kindern.');
  const sync = () => {
    timeIn.disabled = !dueIn.value;
    if (!dueIn.value) { timeIn.value = ''; remind.value = 'none'; }
    remind.disabled = !dueIn.value;
  };
  dueIn.addEventListener('input', sync);
  sync();

  const quick = h('div', { class: 'quick-dates' },
    ...[['Heute', 0], ['Morgen', 1], ['In einer Woche', 7]].map(([label, n]) => h('button', {
      class: 'chip', type: 'button', onclick: () => { dueIn.value = addDays(todayStr(), n); sync(); },
    }, label)),
    h('button', { class: 'chip', type: 'button', onclick: () => { dueIn.value = ''; sync(); } }, 'Kein Datum'));

  sh.body.append(
    field('Aufgabe', title),
    field('Fällig am', dueIn),
    quick,
    field('Uhrzeit (optional)', timeIn),
    remindField,
    field('Klasse', cls),
    h('label', { class: 'check-row', for: 'tk-imp' }, important, h('span', {}, 'Wichtig')),
    field('Notizen', notes),
    err,
  );
  if (task) {
    sh.body.append(h('button', {
      class: 'btn danger-outline block', type: 'button',
      onclick: async () => {
        sh.close();
        await deleteTask(task.id);
        onSaved();
        toast('Aufgabe gelöscht.', { action: 'Rückgängig', onAction: async () => { await saveTask(task); onSaved(); } });
      },
    }, icon('trash', 18), 'Aufgabe löschen'));
  }

  const save = async () => {
    err.replaceChildren();
    if (!title.value.trim()) { err.append(errorText('Gib der Aufgabe einen Titel.')); title.focus(); return; }
    if (timeIn.value && !dueIn.value) { err.append(errorText('Eine Uhrzeit braucht ein Datum.')); return; }
    try {
      const remindVal = remind.value === 'none' || !dueIn.value ? null : Number(remind.value);
      await saveTask({
        ...(task || {}), title: title.value, due: dueIn.value, dueTime: timeIn.value, classId: cls.value, important: important.checked,
        notes: notes.value, remind: remindVal,
      });
      if (remindVal !== null) await ensureReminderPermission().catch(() => {});
      sh.close();
      onSaved();
    } catch (e) {
      err.append(errorText(`Speichern fehlgeschlagen: ${e.message}`));
    }
  };
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
    h('button', { class: 'btn primary', type: 'button', onclick: save }, task ? 'Speichern' : 'Anlegen'),
  );
  if (!task) title.focus({ preventScroll: true });
  return sh;
}

/** Eine Zeile mit Haken. Gibt das <li> zurück. */
export function taskRow(t, classNames, { onChanged = () => {}, today = todayStr() } = {}) {
  const overdue = !t.done && t.due && t.due < today;
  const meta = taskMeta(t, classNames, today);
  const check = h('button', {
    class: `task-check${t.done ? ' on' : ''}`, type: 'button', role: 'checkbox', 'aria-checked': String(t.done),
    'aria-label': `${t.title}: ${t.done ? 'als offen markieren' : 'abhaken'}`,
    onclick: async () => {
      buzz(12);
      const was = t;
      try {
        await setTaskDone(t, !t.done);
      } catch (e) {
        toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
        return;
      }
      onChanged();
      if (!was.done) toast('Aufgabe erledigt.', { action: 'Rückgängig', onAction: async () => { await setTaskDone(was, false); onChanged(); } });
    },
  }, t.done ? icon('check', 18) : null);
  const main = h('button', { class: 'task-main', type: 'button', onclick: () => openTaskForm({ task: t, onSaved: onChanged }) },
    h('span', { class: 'task-title' }, t.important && !t.done ? h('span', { class: 'task-star', title: 'Wichtig' }, icon('star', 14)) : null, t.title),
    meta.length ? h('span', { class: `task-meta${overdue ? ' late' : ''}` }, meta.join(' · ')) : null);
  return h('li', { class: `task-row${t.done ? ' done' : ''}` }, check, main);
}

export async function renderTasks(app, isCurrent = sameRoute()) {
  const [tasks, classes, savedFilter] = await Promise.all([listTasks(), loadClasses(), db.metaGet(FILTER_KEY, '')]);
  if (!isCurrent()) return;
  const classNames = new Map(classes.map((c) => [c.id, c.name]));
  let filter = savedFilter && classNames.has(savedFilter) ? savedFilter : '';
  let showDone = false;
  let dueChoice = '';

  const list = h('div', { class: 'task-sections' });
  const filters = h('div', { class: 'segmented hw-filter', role: 'group', 'aria-label': 'Klasse' });
  const redo = async () => {
    const fresh = await listTasks();
    tasks.length = 0;
    tasks.push(...fresh);
    draw();
  };

  const input = h('input', { type: 'text', id: 'task-new', placeholder: 'Neue Aufgabe', maxLength: 200, autocomplete: 'off', 'aria-label': 'Neue Aufgabe' });
  const add = async () => {
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    try {
      await saveTask({ title: text, due: dueChoice, classId: filter });
    } catch (e) {
      toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
      return;
    }
    buzz(8);
    input.value = '';
    await redo();
    input.focus();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  const dueChips = h('div', { class: 'quick-dates' });
  const drawDue = () => dueChips.replaceChildren(...[['Heute', todayStr()], ['Morgen', addDays(todayStr(), 1)]].map(([label, value]) => h('button', {
    class: 'chip', type: 'button', 'aria-pressed': String(dueChoice === value), onclick: () => { dueChoice = dueChoice === value ? '' : value; drawDue(); },
  }, label)));
  drawDue();

  function draw() {
    // Klassen-Filter
    const used = classes.filter((c) => tasks.some((t) => t.classId === c.id));
    if (filter && !used.some((c) => c.id === filter)) filter = '';
    filters.replaceChildren(...(used.length
      ? [{ id: '', name: 'Alle' }, ...used].map((c) => h('button', {
        class: 'seg', type: 'button', 'aria-pressed': String(filter === c.id),
        onclick: async () => { filter = c.id; await db.metaSet(FILTER_KEY, filter); draw(); },
      }, c.name))
      : []));
    filters.hidden = !used.length;

    const today = todayStr();
    const visible = tasks.filter((t) => !filter || t.classId === filter);
    const groups = new Map(BUCKETS.map((b) => [b.key, []]));
    const done = [];
    for (const t of visible) {
      const b = taskBucket(t, today);
      if (b === 'done') done.push(t); else groups.get(b).push(t);
    }
    const sections = [];
    for (const b of BUCKETS) {
      const items = sortTasks(groups.get(b.key));
      if (!items.length) continue;
      sections.push(h('section', { class: `task-section ${b.key}` },
        h('h2', { class: 'task-head' }, b.title, h('span', { class: 'task-count' }, String(items.length))),
        h('ul', { class: 'task-list' }, items.map((t) => taskRow(t, classNames, { onChanged: redo, today })))));
    }
    if (!sections.length && !done.length) {
      sections.push(h('div', { class: 'task-empty' }, icon('tasks', 30), h('p', {}, tasks.length ? 'Für diese Klasse ist nichts offen.' : 'Noch keine Aufgaben. Schreib oben auf, was erledigt werden soll.')));
    } else if (!sections.length) {
      sections.push(h('div', { class: 'task-empty' }, icon('check', 30), h('p', {}, 'Alles erledigt.')));
    }
    if (done.length) {
      done.sort((a, b) => b.doneTs - a.doneTs);
      sections.push(h('section', { class: 'task-section done' },
        h('h2', { class: 'task-head' },
          h('button', { class: 'task-fold', type: 'button', 'aria-expanded': String(showDone), onclick: () => { showDone = !showDone; draw(); } },
            icon(showDone ? 'chevron' : 'chevronRight', 18), `Erledigt`, h('span', { class: 'task-count' }, String(done.length)))),
        showDone
          ? h('div', {},
            h('ul', { class: 'task-list' }, done.map((t) => taskRow(t, classNames, { onChanged: redo, today }))),
            h('button', {
              class: 'btn small danger-outline', type: 'button',
              onclick: async () => {
                if (!(await confirmDialog({ title: 'Erledigte entfernen?', message: `${plural(done.length, 'erledigte Aufgabe wird', 'erledigte Aufgaben werden')} gelöscht.`, confirmLabel: 'Entfernen', danger: true }))) return;
                await clearDoneTasks();
                await redo();
              },
            }, 'Erledigte entfernen'))
          : null));
    }
    clear(list);
    list.append(...sections);
  }
  const onPlan = () => { if (document.body.contains(list)) redo(); else plan.removeEventListener('plan', onPlan); };
  plan.addEventListener('plan', onPlan);

  clear(app);
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Zum Startmenü' }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, 'Aufgaben')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Aufgabe mit Details anlegen', onclick: () => openTaskForm({ due: dueChoice, classId: filter, onSaved: redo }) }, icon('plus')),
    ),
    h('main', { class: 'page' },
      h('div', { class: 'task-add' },
        h('div', { class: 'task-add-row' }, input, h('button', { class: 'btn primary', type: 'button', onclick: add }, 'Hinzufügen')),
        dueChips),
      filters,
      list,
    ),
  );
  draw();
}

