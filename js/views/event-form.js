// Formular für Termine: neu anlegen, ändern, löschen und als .ics-Datei weitergeben.

import { h, saveFile, safeFilename } from '../util.js';
import { icon, openSheet, field, errorText, toast, confirmDialog } from '../ui.js';
import * as db from '../db.js';
import { collator } from '../util.js';
import {
  COLORS, REPEATS, REMIND_TIMED, REMIND_ALLDAY, DEFAULT_MINUTES, remindLabel, eventProblem, saveEvent, deleteEvent, skipOccurrence, calSettings,
} from '../plan.js';
import { buildIcs } from '../ics.js';
import { WEEKDAYS_MO, toMinutes, fromMinutes, weekdayMo, todayStr, deWeekdayDate, deDate } from '../dates.js';
import { ensureReminderPermission } from '../reminders.js';

/** Alle Klassen für die Auswahl (ohne Zähler, schnell). */
export async function classOptions() {
  return (await db.getAll('classes')).sort((a, b) => collator.compare(a.name, b.name));
}

/** Gibt Termine als .ics-Datei weiter (Speichern unter, Teilen oder Download). */
export async function shareIcs(events, filename, classes = []) {
  const names = new Map(classes.map((c) => [c.id, c.name]));
  const blob = new Blob([buildIcs(events, { classNames: names })], { type: 'text/calendar' });
  let status = await saveFile(blob, filename, { shareType: 'text/calendar' });
  if (status === 'needs-gesture') status = await saveFile(blob, filename, { forceDownload: true });
  return status;
}

const sel = (id, options, value, label) => {
  const el = h('select', { id }, options.map((o) => h('option', { value: String(o.value) }, o.label)));
  el.value = String(value);
  return label ? field(label, el) : el;
};

/**
 * occ: ein Termin aus dem Kalender (bearbeiten) oder null (neu). date/start: Vorbelegung für neue Termine.
 * onSaved() wird nach jeder Änderung aufgerufen, damit der Kalender neu zeichnet.
 */
export async function openEventForm({ occ = null, date = todayStr(), start = '', classId = '', onSaved = () => {} } = {}) {
  const [classes, settings] = await Promise.all([classOptions(), calSettings()]);
  const ev = occ ? occ.ev : null;
  const sh = openSheet({ title: ev ? 'Termin bearbeiten' : 'Neuer Termin' });
  const defStart = start || '08:00';
  const f = ev
    ? { ...ev, repeatDays: [...ev.repeatDays] }
    : {
        title: '', allDay: false, date, endDate: date, start: defStart, end: fromMinutes(Math.min(toMinutes(defStart) + DEFAULT_MINUTES, 24 * 60 - 1)),
        classId, color: 'blue', place: '', notes: '', repeat: 'none', repeatDays: [weekdayMo(date)], until: '', remind: settings.remind,
      };
  let customDays = !!ev && ev.repeat !== 'none';
  let duration = toMinutes(f.end || '08:45') - toMinutes(f.start || '08:00');
  if (duration <= 0) duration = DEFAULT_MINUTES;

  const err = h('div');
  const title = h('input', { type: 'text', value: f.title, placeholder: 'z. B. Elternabend 7b', autocomplete: 'off', maxLength: 120, id: 'ev-title' });
  const allDay = h('input', { type: 'checkbox', id: 'ev-allday', checked: f.allDay });
  const date1 = h('input', { type: 'date', value: f.date, id: 'ev-date' });
  const date2 = h('input', { type: 'date', value: f.endDate || f.date, id: 'ev-date2' });
  const t1 = h('input', { type: 'time', value: f.start || '08:00', id: 'ev-start' });
  const t2 = h('input', { type: 'time', value: f.end || '08:45', id: 'ev-end' });
  const cls = sel('ev-class', [{ value: '', label: 'Keine Klasse' }, ...classes.map((c) => ({ value: c.id, label: c.name }))], classes.some((c) => c.id === f.classId) ? f.classId : '');
  const repeat = sel('ev-repeat', REPEATS.map((r) => ({ value: r.key, label: r.label })), f.repeat);
  const until = h('input', { type: 'date', value: f.until || '', id: 'ev-until' });
  const place = h('input', { type: 'text', value: f.place, autocomplete: 'off', maxLength: 120, id: 'ev-place', placeholder: 'z. B. Raum 204' });
  const notes = h('textarea', { rows: 3, maxLength: 2000, id: 'ev-notes', placeholder: 'Notizen' });
  notes.value = f.notes;
  const remind = h('select', { id: 'ev-remind' });
  const fillRemind = () => {
    const kind = allDay.checked ? 'allday' : 'timed';
    const list = allDay.checked ? REMIND_ALLDAY : REMIND_TIMED;
    remind.replaceChildren(...list.map((m) => h('option', { value: m === null ? 'none' : String(m) }, remindLabel(m, kind))));
  };
  const setRemind = (m) => { remind.value = m === null || m === undefined ? 'none' : String(m); if (remind.value !== (m === null || m === undefined ? 'none' : String(m))) remind.value = 'none'; };
  fillRemind();
  setRemind(ev ? ev.remind : f.allDay ? 840 : f.remind);

  // Farbe
  let color = f.color;
  const swatches = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Farbe' });
  const drawSwatches = () => swatches.replaceChildren(...COLORS.map((c) => h('button', {
    class: `swatch c-${c.key}`, type: 'button', 'aria-label': c.label, 'aria-pressed': String(color === c.key), onclick: () => { color = c.key; drawSwatches(); },
  }, color === c.key ? icon('check', 18) : null)));
  drawSwatches();

  // Wochentage
  const days = new Set(f.repeatDays);
  const dowRow = h('div', { class: 'dow-chips', role: 'group', 'aria-label': 'Wochentage' });
  const drawDays = () => dowRow.replaceChildren(...WEEKDAYS_MO.map((n, i) => h('button', {
    class: 'chip', type: 'button', 'aria-pressed': String(days.has(i)), onclick: () => {
      if (days.has(i) && days.size === 1) return; // mindestens ein Tag
      if (days.has(i)) days.delete(i); else days.add(i);
      customDays = true;
      drawDays();
    },
  }, n)));
  drawDays();

  const timeRow = h('div', { class: 'field-row' }, field('Von', t1), field('Bis', t2));
  const endDateRow = field('Bis (mehrere Tage)', date2);
  const untilRow = field('Wiederholen bis (leer = ohne Ende)', until);
  const dowField = h('div', { class: 'field' }, h('span', { class: 'label' }, 'Wochentage'), dowRow);
  const sync = () => {
    timeRow.hidden = allDay.checked;
    endDateRow.hidden = !allDay.checked || repeat.value !== 'none';
    dowField.hidden = !['weekly', 'biweekly'].includes(repeat.value);
    untilRow.hidden = repeat.value === 'none';
  };
  allDay.addEventListener('change', () => { fillRemind(); setRemind(allDay.checked ? 840 : settings.remind); sync(); });
  repeat.addEventListener('change', sync);
  t1.addEventListener('change', () => {
    if (!t1.value) return;
    t2.value = fromMinutes(Math.min(toMinutes(t1.value) + duration, 24 * 60 - 1));
  });
  t2.addEventListener('change', () => {
    if (t1.value && t2.value && toMinutes(t2.value) > toMinutes(t1.value)) duration = toMinutes(t2.value) - toMinutes(t1.value);
  });
  date1.addEventListener('change', () => {
    if (!date1.value) return;
    if (date2.value < date1.value) date2.value = date1.value;
    if (!customDays) { days.clear(); days.add(weekdayMo(date1.value)); drawDays(); }
  });
  sync();

  sh.body.append(
    field('Titel', title),
    h('label', { class: 'check-row', for: 'ev-allday' }, allDay, h('span', {}, 'Ganztägig')),
    field('Datum', date1),
    timeRow,
    endDateRow,
    field('Klasse', cls),
    field('Wiederholung', repeat),
    dowField,
    untilRow,
    field('Erinnerung', remind, 'Die Mitteilung zeigt den Titel des Termins. Namen von Kindern gehören nicht in den Titel.'),
    h('div', { class: 'field' }, h('span', { class: 'label' }, 'Farbe'), swatches),
    field('Ort', place),
    field('Notizen', notes),
    err,
  );

  if (ev) {
    sh.body.append(
      h('div', { class: 'section-gap' }),
      h('button', {
        class: 'btn block', type: 'button',
        onclick: async () => {
          err.replaceChildren();
          try {
            const status = await shareIcs([ev], `Termin-${safeFilename(ev.title)}.ics`, classes);
            if (status !== 'cancelled') toast('Termin gespeichert. Öffne die Datei, um ihn in einen anderen Kalender zu übernehmen.', { duration: 6000 });
          } catch (e) {
            err.append(errorText(`Konnte die Datei nicht erstellen: ${e.message}`));
          }
        },
      }, icon('download', 18), 'Als .ics-Datei speichern'),
      h('button', { class: 'btn danger-outline block', type: 'button', onclick: () => removeFlow() }, icon('trash', 18), 'Termin löschen'),
    );
    if (ev.repeat !== 'none') sh.body.append(h('p', { class: 'hint' }, 'Änderungen gelten für alle Termine dieser Serie.'));
  }

  const collect = () => ({
    id: ev ? ev.id : undefined,
    createdAt: ev ? ev.createdAt : undefined,
    exdates: ev ? ev.exdates : [],
    title: title.value,
    allDay: allDay.checked,
    date: date1.value,
    endDate: allDay.checked && repeat.value === 'none' ? date2.value || date1.value : date1.value,
    start: allDay.checked ? '' : t1.value,
    end: allDay.checked ? '' : t2.value,
    classId: cls.value,
    color,
    place: place.value,
    notes: notes.value,
    repeat: repeat.value,
    repeatDays: [...days].sort(),
    until: repeat.value === 'none' ? '' : until.value,
    remind: remind.value === 'none' ? null : Number(remind.value),
  });

  const save = async () => {
    err.replaceChildren();
    const data = collect();
    const problem = eventProblem(data);
    if (problem) {
      err.append(errorText(problem));
      (problem.includes('Titel') ? title : date1).focus();
      return;
    }
    try {
      await saveEvent(data);
      if (data.remind !== null) await ensureReminderPermission().catch(() => {}); // fragt einmal nach der Erlaubnis für Mitteilungen
      sh.close();
      onSaved();
    } catch (e) {
      err.append(errorText(`Speichern fehlgeschlagen: ${e.message}`));
    }
  };
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

  async function removeFlow() {
    if (ev.repeat === 'none') {
      if (!(await confirmDialog({ title: 'Termin löschen?', message: `„${ev.title}“ wird gelöscht.`, confirmLabel: 'Löschen', danger: true }))) return;
      sh.close();
      await deleteEvent(ev.id);
      onSaved();
      toast('Termin gelöscht.', { action: 'Rückgängig', onAction: async () => { await saveEvent(ev); onSaved(); } });
      return;
    }
    const choice = await new Promise((resolve) => {
      let answer = null;
      const dlg = openSheet({ title: 'Termin der Serie löschen', size: 'small', onClose: () => resolve(answer) });
      const pick = (value) => () => { answer = value; dlg.close(); };
      dlg.body.append(h('p', { class: 'dialog-text' }, `„${ev.title}“ wiederholt sich. Was soll gelöscht werden?`));
      dlg.setActions(
        h('button', { class: 'btn', type: 'button', onclick: pick(null) }, 'Abbrechen'),
        h('button', { class: 'btn danger-outline', type: 'button', onclick: pick('one') }, `Nur ${occ ? deWeekdayDate(occ.date) : 'diesen'}`),
        h('button', { class: 'btn danger', type: 'button', onclick: pick('all') }, 'Alle der Serie'),
      );
    });
    if (!choice) return;
    sh.close();
    if (choice === 'one') {
      await skipOccurrence(ev, occ.date);
      onSaved();
      toast(`Termin am ${deDate(occ.date)} gelöscht.`, { action: 'Rückgängig', onAction: async () => { await saveEvent(ev); onSaved(); } });
    } else {
      await deleteEvent(ev.id);
      onSaved();
      toast('Serie gelöscht.', { action: 'Rückgängig', onAction: async () => { await saveEvent(ev); onSaved(); } });
    }
  }

  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
    h('button', { class: 'btn primary', type: 'button', onclick: save }, ev ? 'Speichern' : 'Anlegen'),
  );
  if (!ev) title.focus({ preventScroll: true });
  return sh;
}

