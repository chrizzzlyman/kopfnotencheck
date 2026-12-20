// Notenübersicht einer Klasse: Fächer, Leistungen, Einzelnoten und Durchschnitt.
// Alles liegt im verschlüsselten Notentresor (siehe vault.js). Ohne Passwort wird hier nichts angezeigt.

import { h, clear, plural, collator, androidBridge } from '../util.js';
import { icon, openSheet, field, errorText, toast, confirmDialog, closeAllOverlays, buzz, sameRoute } from '../ui.js';
import { S } from '../state.js';
import { backFromClass } from '../nav.js';
import * as db from '../db.js';
import * as vault from '../vault.js';
import {
  GRADES, gradeLabel, TYPES, typeLabel, typeWeight, WEIGHTS, STEPS, DEFAULT_STEP, SUBJECT_PRESETS, subjectAverage, assessmentAverage,
  formatAverage, newSubject, newAssessment, pruneStudents,
} from '../grades.js';
import { deDate } from '../dates.js';

const STEP_KEY = 'grades:step';
const ui = { classId: '', subject: '', auto: true };
let lockHandler = null;
let hiddenHandler = null;

// ---------------------------------------------------------------- Bildschirmschutz

/** Android: Screenshots und Vorschau in der App-Übersicht sperren, solange Noten sichtbar sind. */
function secure(on) {
  const bridge = androidBridge();
  if (bridge && typeof bridge.setTemporarySecure === 'function') {
    try { bridge.setTemporarySecure(!!on); } catch { /* ältere Hülle */ }
  }
}

function watchHidden(on) {
  if (hiddenHandler) document.removeEventListener('visibilitychange', hiddenHandler);
  hiddenHandler = null;
  if (!on) { document.body.classList.remove('covered'); return; }
  // Im Hintergrund wird der Inhalt verdeckt (App-Wechsler zeigt keine Noten)
  hiddenHandler = () => document.body.classList.toggle('covered', document.visibilityState === 'hidden');
  document.addEventListener('visibilitychange', hiddenHandler);
}

/** Beim Verlassen der Notenansicht: Schutz zurücknehmen. Der Tresor bleibt bis zur Zeitsperre offen. */
export function leaveGrades() {
  secure(false);
  watchHidden(false);
  if (lockHandler) vault.vaultEvents.removeEventListener('lock', lockHandler);
  lockHandler = null;
}

// ---------------------------------------------------------------- Hilfen

const orderedStudents = () => [...S.students].sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || collator.compare(a.name, b.name));
const passwordInput = (id, label, autocomplete = 'new-password') => h('input', {
  type: 'password', id, autocomplete, autocapitalize: 'off', autocorrect: 'off', spellcheck: false, maxLength: vault.MAX_PASSWORD_LEN, 'aria-label': label,
});

function shell(app, { title, subtitle = '', actions = [], body }) {
  clear(app);
  const back = backFromClass();
  app.append(
    h('header', { class: 'topbar' },
      h('a', { class: 'icon-btn', href: back.href, 'aria-label': back.label }, icon('back')),
      h('div', { class: 'title-block' }, h('h1', { class: 'title' }, title), subtitle ? h('span', { class: 'subtitle' }, subtitle) : null),
      ...actions),
    h('main', { class: 'page grades-page' }, ...(Array.isArray(body) ? body : [body])),
  );
}

// ---------------------------------------------------------------- Einstiegspunkt

export async function renderGrades(app, isCurrent = sameRoute()) {
  const cls = S.cls;
  if (ui.classId !== cls.id) { ui.classId = cls.id; ui.subject = ''; }
  if (lockHandler) vault.vaultEvents.removeEventListener('lock', lockHandler);
  lockHandler = () => {
    if (!location.hash.endsWith('/noten')) return;
    closeAllOverlays();
    secure(false);
    renderGrades(app);
  };
  vault.vaultEvents.addEventListener('lock', lockHandler);

  if (!vault.cryptoSupported()) {
    secure(false);
    shell(app, { title: 'Noten', subtitle: cls.name, body: h('section', { class: 'empty' }, icon('lock', 36),
      h('h2', {}, 'Hier nicht möglich'),
      h('p', {}, 'Für den Notentresor braucht dein Browser die Verschlüsselung (Web Crypto). Sie gibt es nur auf Seiten mit https:// und in der Android-App. Öffne die App über ihre https-Adresse.')) });
    return;
  }
  const exists = await vault.vaultExists();
  if (!isCurrent()) return;
  if (!exists) { secure(false); setupView(app); return; }
  if (!vault.isUnlocked()) { secure(false); await unlockView(app); return; }
  await mainView(app, isCurrent);
}

// ---------------------------------------------------------------- Einrichten

function setupView(app) {
  const pw = passwordInput('gr-pw', 'Notenpasswort');
  const pw2 = passwordInput('gr-pw2', 'Notenpasswort wiederholen');
  const show = h('input', { type: 'checkbox', id: 'gr-show' });
  show.addEventListener('change', () => { pw.type = show.checked ? 'text' : 'password'; pw2.type = pw.type; });
  const ack = h('input', { type: 'checkbox', id: 'gr-ack' });
  const err = h('div');
  const go = h('button', { class: 'btn primary block big', type: 'button' }, icon('shield', 20), 'Notentresor einrichten');
  const submit = async () => {
    err.replaceChildren();
    const problem = vault.passwordProblem(pw.value);
    if (problem) { err.append(errorText(problem)); pw.focus(); return; }
    if (pw.value !== pw2.value) { err.append(errorText('Die beiden Passwörter sind nicht gleich.')); pw2.focus(); return; }
    if (!ack.checked) { err.append(errorText('Bitte bestätige, dass du die Hinweise zum vergessenen Passwort verstanden hast.')); ack.focus(); return; }
    go.disabled = true;
    go.lastChild.textContent = 'Richte ein …';
    try {
      await vault.setup(pw.value);
      pw.value = '';
      pw2.value = '';
      toast('Notentresor eingerichtet.');
      renderGrades(app);
    } catch (e) {
      err.append(errorText(e.message));
      go.disabled = false;
      go.lastChild.textContent = 'Notentresor einrichten';
    }
  };
  go.addEventListener('click', submit);
  pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  shell(app, {
    title: 'Noten',
    subtitle: S.cls.name,
    body: h('section', { class: 'vault-card' },
      h('div', { class: 'vault-ico', 'aria-hidden': 'true' }, icon('shield', 34)),
      h('h2', {}, 'Notentresor einrichten'),
      h('p', { class: 'dialog-text' }, 'Noten sind besonders schutzbedürftig. Sie werden deshalb nur verschlüsselt auf diesem Gerät gespeichert (AES-256) und sind nur mit deinem Notenpasswort lesbar. Nach wenigen Minuten ohne Eingabe sperrt sich der Tresor von selbst.'),
      h('div', { class: 'stack' },
        field('Notenpasswort', pw, `Mindestens ${vault.MIN_PASSWORD_LEN} Zeichen. Ein Satz aus mehreren Wörtern ist sicher und leicht zu merken.`),
        field('Passwort wiederholen', pw2),
        h('label', { class: 'check-row', for: 'gr-show' }, show, h('span', {}, 'Passwort anzeigen')),
        h('p', { class: 'hint bk-warn' }, 'Das Passwort wird nirgends gespeichert und lässt sich nicht zurücksetzen. Wenn du es vergisst, sind alle Noten für immer verloren. Es gibt keine Hintertür, auch nicht für mich oder den Anbieter. Notiere es dir an einem sicheren Ort.'),
        h('label', { class: 'check-row top', for: 'gr-ack' }, ack, h('span', {}, 'Ich habe verstanden: Ohne dieses Passwort gibt es keine Wiederherstellung der Noten.')),
        err,
        go)),
  });
  pw.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- Entsperren

async function unlockView(app) {
  const pw = passwordInput('gr-open', 'Notenpasswort', 'current-password');
  const err = h('div');
  const go = h('button', { class: 'btn primary block big', type: 'button' }, icon('lock', 20), 'Entsperren');
  let timer = null;
  const countdown = (seconds) => {
    clearInterval(timer);
    let left = seconds;
    go.disabled = true;
    const tick = () => {
      err.replaceChildren(errorText(`Zu viele Versuche. Bitte warte noch ${left} ${left === 1 ? 'Sekunde' : 'Sekunden'}.`));
      if (left <= 0) { clearInterval(timer); err.replaceChildren(); go.disabled = false; pw.focus(); }
      left -= 1;
    };
    tick();
    timer = setInterval(tick, 1000);
  };
  const submit = async () => {
    if (go.disabled) return;
    err.replaceChildren();
    if (!pw.value) { err.append(errorText('Gib das Notenpasswort ein.')); pw.focus(); return; }
    go.disabled = true;
    go.lastChild.textContent = 'Prüfe …';
    try {
      const r = await vault.unlock(pw.value);
      if (r.ok) { pw.value = ''; renderGrades(app); return; }
      go.lastChild.textContent = 'Entsperren';
      if (r.wait > 0) { countdown(r.wait); return; }
      err.append(errorText(`Falsches Passwort.${r.left > 0 ? ` Noch ${plural(r.left, 'Versuch', 'Versuche')} ohne Wartezeit.` : ''}`));
      go.disabled = false;
      pw.select();
    } catch (e) {
      go.lastChild.textContent = 'Entsperren';
      go.disabled = false;
      err.append(errorText(e.message));
    }
  };
  go.addEventListener('click', submit);
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  shell(app, {
    title: 'Noten',
    subtitle: S.cls.name,
    body: h('section', { class: 'vault-card' },
      h('div', { class: 'vault-ico', 'aria-hidden': 'true' }, icon('lock', 34)),
      h('h2', {}, 'Notentresor ist gesperrt'),
      h('p', { class: 'dialog-text' }, 'Gib dein Notenpasswort ein, um die Noten zu sehen.'),
      h('div', { class: 'stack' }, field('Notenpasswort', pw), err, go,
        h('button', { class: 'link', type: 'button', onclick: () => forgotSheet(app) }, 'Passwort vergessen?'))),
  });
  const wait = await vault.pendingWait();
  if (wait > 0) countdown(wait);
  else pw.focus({ preventScroll: true });
}

function forgotSheet(app) {
  const sh = openSheet({ title: 'Passwort vergessen?', size: 'small' });
  sh.body.append(
    h('p', { class: 'dialog-text' }, 'Das Notenpasswort lässt sich nicht zurücksetzen. Die Noten sind verschlüsselt, ohne das Passwort kann sie niemand lesen.'),
    h('p', { class: 'dialog-text' }, 'Wenn du eine Sicherung hast, die du mit einem früheren Passwort angelegt hast, brauchst du dieses frühere Passwort. Sonst bleibt nur, den Notentresor zu löschen und neu zu beginnen. Beobachtungen, Hausaufgaben, Termine und alles andere in der App bleiben dabei erhalten.'),
  );
  sh.setActions(
    h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Zurück'),
    h('button', { class: 'btn danger-outline', type: 'button', onclick: async () => { sh.close(); if (await deleteVaultFlow()) renderGrades(app); } }, 'Notentresor löschen'),
  );
}

/** Zwei Schritte: Warnung, dann Eingabe von LÖSCHEN. Gibt true zurück, wenn gelöscht wurde. */
async function deleteVaultFlow() {
  const sure = await confirmDialog({
    title: 'Notentresor löschen?',
    message: ['Alle Noten aller Klassen und das Notenpasswort werden gelöscht. Das lässt sich nicht rückgängig machen.', 'Die übrigen Daten der App bleiben erhalten.'],
    confirmLabel: 'Weiter',
    danger: true,
  });
  if (!sure) return false;
  return new Promise((resolve) => {
    let done = false;
    const sh = openSheet({ title: 'Zur Sicherheit', size: 'small', onClose: () => resolve(done) });
    const input = h('input', { type: 'text', id: 'gr-del', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false });
    const err = h('div');
    sh.body.append(h('p', { class: 'dialog-text' }, 'Tippe LÖSCHEN, um alle Noten endgültig zu löschen.'), field('Bestätigung', input), err);
    sh.setActions(
      h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'),
      h('button', {
        class: 'btn danger', type: 'button',
        onclick: async () => {
          if (input.value.trim().toUpperCase() !== 'LÖSCHEN') { err.replaceChildren(errorText('Bitte tippe LÖSCHEN.')); return; }
          await vault.removeVault();
          done = true;
          toast('Notentresor gelöscht.');
          sh.close();
        },
      }, 'Endgültig löschen'),
    );
    input.focus({ preventScroll: true });
  });
}

// ---------------------------------------------------------------- Hauptansicht

async function mainView(app, isCurrent) {
  const cls = S.cls;
  let data;
  try {
    data = await vault.loadClass(cls.id);
  } catch (e) {
    if (e.code === 'locked') { renderGrades(app); return; }
    shell(app, { title: 'Noten', subtitle: cls.name, body: h('section', { class: 'empty' }, h('h2', {}, 'Noten nicht lesbar'), h('p', {}, e.message),
      h('p', {}, 'Wenn die Daten beschädigt sind, kannst du in den Einstellungen die Noten dieser Klasse löschen oder die Sicherung wiederherstellen.'),
      h('button', { class: 'btn', type: 'button', onclick: () => settingsSheet(app, null) }, 'Einstellungen'))});
    return;
  }
  if (!isCurrent()) return;
  const students = orderedStudents();
  const ids = students.map((s) => s.id);
  let step = await db.metaGet(STEP_KEY, DEFAULT_STEP);
  if (!STEPS.includes(step)) step = DEFAULT_STEP;
  if (pruneStudents(data, ids) > 0) await vault.saveClass(cls.id, data).catch(() => {});
  secure(true);
  watchHidden(true);

  const content = h('div', { class: 'grades-content' });
  const chips = h('div', { class: 'class-chips grade-chips', role: 'group', 'aria-label': 'Fach' });

  const save = async () => {
    try {
      await vault.saveClass(cls.id, data);
    } catch (e) {
      if (e.code === 'locked') { renderGrades(app); return false; }
      toast(`Nicht gespeichert: ${e.message}`, { kind: 'error' });
      return false;
    }
    return true;
  };

  const subjectById = (id) => data.subjects.find((s) => s.id === id) || null;

  function drawChips() {
    clear(chips);
    chips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!ui.subject), onclick: () => { ui.subject = ''; draw(); } }, 'Übersicht'));
    for (const s of data.subjects) {
      chips.append(h('button', { class: 'chip', type: 'button', 'aria-pressed': String(ui.subject === s.id), onclick: () => { ui.subject = s.id; draw(); } }, s.name));
    }
    chips.append(h('button', { class: 'chip ghost', type: 'button', onclick: () => addSubjectSheet() }, icon('plus', 18), 'Fach'));
  }

  function draw() {
    if (ui.subject && !subjectById(ui.subject)) ui.subject = '';
    drawChips();
    clear(content);
    if (!students.length) {
      content.append(h('section', { class: 'empty' }, h('h2', {}, 'Keine Kinder in dieser Klasse'), h('p', {}, 'Füge unter „Verwalten“ Kinder hinzu, dann kannst du Noten eintragen.')));
    } else if (!data.subjects.length) {
      content.append(emptySubjects());
    } else if (!ui.subject) {
      content.append(overviewTable());
    } else {
      content.append(subjectView(subjectById(ui.subject)));
    }
  }

  function emptySubjects() {
    return h('section', { class: 'empty' },
      icon('grades', 36),
      h('h2', {}, 'Noch kein Fach'),
      h('p', {}, 'Lege ein Fach an, zum Beispiel Deutsch. Danach trägst du Leistungen wie Klassenarbeiten und Tests mit ihrer Gewichtung ein.'),
      h('button', { class: 'btn primary', type: 'button', onclick: () => addSubjectSheet() }, icon('plus', 18), 'Fach anlegen'));
  }

  // ----- Übersicht: Kinder × Fächer
  function overviewTable() {
    const head = h('tr', {}, h('th', { class: 'name', scope: 'col' }, 'Name'),
      data.subjects.map((s) => h('th', { scope: 'col' }, h('button', { class: 'head-btn', type: 'button', onclick: () => { ui.subject = s.id; draw(); } }, s.name))));
    const rows = students.map((st) => h('tr', {}, h('th', { class: 'name', scope: 'row' }, st.name),
      data.subjects.map((s) => {
        const avg = subjectAverage(s, st.id, step);
        return h('td', { class: `avg-cell${avg === null ? ' none' : ''}` }, formatAverage(avg));
      })));
    return h('div', {},
      h('div', { class: 'grade-wrap' }, h('table', { class: 'grade-table overview' }, h('thead', {}, head), h('tbody', {}, rows))),
      h('p', { class: 'hint grade-note' }, 'Durchschnitt je Fach, gewichtet nach den Leistungen. Tippe auf ein Fach, um Noten einzutragen.'));
  }

  // ----- Ein Fach: Kinder × Leistungen
  function subjectView(subject) {
    const head = h('tr', {},
      h('th', { class: 'name', scope: 'col' }, 'Name'),
      subject.assessments.map((a) => h('th', { scope: 'col', class: 'assess' },
        h('button', { class: 'head-btn assess-head', type: 'button', onclick: () => assessmentSheet(subject, a) },
          h('span', { class: 'ah-title' }, a.title),
          h('span', { class: 'ah-sub' }, `${typeLabel(a.type)}${a.date ? ` · ${deDate(a.date).slice(0, 6)}` : ''}`),
          h('span', { class: 'ah-weight' }, `×${String(a.weight).replace('.', ',')}`)))),
      h('th', { class: 'avg', scope: 'col' }, 'Ø'));
    const body = students.map((st, i) => h('tr', {},
      h('th', { class: 'name', scope: 'row' }, st.name),
      subject.assessments.map((a) => {
        const g = a.grades[st.id];
        return h('td', {}, h('button', {
          class: `gcell${g ? '' : ' blank'}`, type: 'button', 'data-g': g ? g[0] : '',
          'aria-label': `${st.name}, ${a.title}: ${g ? `Note ${gradeLabel(g)}` : 'keine Note'}`,
          onclick: () => picker(subject, a, i),
        }, g ? gradeLabel(g) : '–'));
      }),
      h('td', { class: 'avg' }, formatAverage(subjectAverage(subject, st.id, step)))));
    const classAvg = subject.assessments.length
      ? h('tr', { class: 'foot' },
        h('th', { class: 'name', scope: 'row' }, 'Ø Klasse'),
        subject.assessments.map((a) => h('td', { class: 'avg-cell' }, formatAverage(assessmentAverage(a, ids, step)))),
        h('td', { class: 'avg' }, formatAverage(classMean(subject))))
      : null;
    return h('div', {},
      h('div', { class: 'grade-bar' },
        h('h2', { class: 'grade-subject' }, subject.name),
        h('div', { class: 'grade-bar-btns' },
          h('button', { class: 'btn small', type: 'button', onclick: () => subjectSheet(subject) }, icon('edit', 16), 'Fach'),
          h('button', { class: 'btn small primary', type: 'button', onclick: () => assessmentSheet(subject, null) }, icon('plus', 16), 'Leistung'))),
      subject.assessments.length
        ? h('div', { class: 'grade-wrap' }, h('table', { class: 'grade-table' }, h('thead', {}, head), h('tbody', {}, body), classAvg ? h('tfoot', {}, classAvg) : null))
        : h('section', { class: 'empty' }, h('h2', {}, 'Noch keine Leistung'),
          h('p', {}, 'Lege eine Klassenarbeit, einen Test oder eine mündliche Note an. Jede Leistung hat ein Gewicht, das in den Durchschnitt eingeht.'),
          h('button', { class: 'btn primary', type: 'button', onclick: () => assessmentSheet(subject, null) }, icon('plus', 18), 'Leistung anlegen')),
      subject.assessments.length ? h('p', { class: 'hint grade-note' }, `Ø = gewichteter Durchschnitt. Plus und Minus zählen ±${String(step).replace('.', ',')}. Kinder ohne Note in einer Leistung werden dort nicht mitgerechnet.`) : null);
  }

  /** Mittelwert der Durchschnitte aller Kinder in einem Fach. */
  function classMean(subject) {
    const avgs = students.map((st) => subjectAverage(subject, st.id, step)).filter((v) => v !== null);
    return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  }

  // ----- Noteneingabe: ein Kind nach dem anderen
  function picker(subject, assessment, startIndex) {
    let index = startIndex;
    const sh = openSheet({ title: students[index].name, subtitle: `${assessment.title} · ${subject.name}`, size: 'small' });
    const grid = h('div', { class: 'pick-grid', role: 'group', 'aria-label': 'Note wählen' });
    const auto = h('input', { type: 'checkbox', id: 'gr-auto', checked: ui.auto });
    auto.addEventListener('change', () => { ui.auto = auto.checked; });
    const pos = h('span', { class: 'pick-pos' });
    const paint = () => {
      const st = students[index];
      sh.setTitle(st.name);
      pos.textContent = `${index + 1} von ${students.length}`;
      const cur = assessment.grades[st.id] || '';
      clear(grid);
      for (const g of GRADES) {
        grid.append(h('button', { class: 'pick', type: 'button', 'data-g': g[0], 'aria-pressed': String(cur === g), onclick: () => choose(g) }, gradeLabel(g)));
      }
      grid.append(h('button', { class: 'pick none', type: 'button', 'aria-pressed': String(!cur), onclick: () => choose('') }, 'Keine Note'));
    };
    const choose = async (g) => {
      const st = students[index];
      buzz(10);
      if (g) assessment.grades[st.id] = g; else delete assessment.grades[st.id];
      if (!(await save())) return;
      draw();
      if (ui.auto && index < students.length - 1) { index += 1; paint(); } else sh.close();
    };
    sh.body.append(
      h('div', { class: 'pick-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voriges Kind', onclick: () => { index = (index + students.length - 1) % students.length; paint(); } }, icon('chevronLeft')),
        pos,
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nächstes Kind', onclick: () => { index = (index + 1) % students.length; paint(); } }, icon('chevronRight'))),
      grid,
      h('label', { class: 'check-row', for: 'gr-auto' }, auto, h('span', {}, 'Danach zum nächsten Kind')));
    sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
    paint();
  }

  // ----- Fach anlegen und ändern
  function addSubjectSheet() {
    const sh = openSheet({ title: 'Fach anlegen', size: 'small' });
    const name = h('input', { type: 'text', id: 'gr-subj', maxLength: 60, autocomplete: 'off', placeholder: 'z. B. Deutsch' });
    const err = h('div');
    const have = new Set(data.subjects.map((s) => s.name.toLowerCase()));
    const add = async (n) => {
      const t = n.trim();
      if (!t) { err.replaceChildren(errorText('Gib dem Fach einen Namen.')); name.focus(); return; }
      if (have.has(t.toLowerCase())) { err.replaceChildren(errorText('Dieses Fach gibt es schon.')); return; }
      const subject = newSubject(t);
      data.subjects.push(subject);
      if (!(await save())) return;
      ui.subject = subject.id;
      sh.close();
      draw();
    };
    sh.body.append(
      h('div', { class: 'dow-chips' }, SUBJECT_PRESETS.filter((p) => !have.has(p.toLowerCase())).map((p) => h('button', { class: 'chip', type: 'button', onclick: () => add(p) }, p))),
      field('Anderes Fach', name), err);
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: () => add(name.value) }, 'Anlegen'));
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(name.value); });
  }

  function subjectSheet(subject) {
    const sh = openSheet({ title: 'Fach bearbeiten', size: 'small' });
    const name = h('input', { type: 'text', id: 'gr-subj-n', maxLength: 60, value: subject.name, autocomplete: 'off' });
    const err = h('div');
    sh.body.append(field('Name', name), err,
      h('button', {
        class: 'btn danger-outline block', type: 'button',
        onclick: async () => {
          const n = subject.assessments.reduce((sum, a) => sum + Object.keys(a.grades).length, 0);
          if (!(await confirmDialog({ title: 'Fach löschen?', message: `„${subject.name}“ wird mit allen Leistungen und ${plural(n, 'Note', 'Noten')} gelöscht.`, confirmLabel: 'Löschen', danger: true }))) return;
          data.subjects.splice(data.subjects.indexOf(subject), 1);
          ui.subject = '';
          if (await save()) { sh.close(); draw(); }
        },
      }, icon('trash', 18), 'Fach löschen'));
    const ok = async () => {
      const t = name.value.trim();
      if (!t) { err.replaceChildren(errorText('Gib dem Fach einen Namen.')); return; }
      subject.name = t.slice(0, 60);
      if (await save()) { sh.close(); draw(); }
    };
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: ok }, 'Speichern'));
  }

  // ----- Leistung anlegen und ändern
  function assessmentSheet(subject, assessment) {
    const sh = openSheet({ title: assessment ? 'Leistung bearbeiten' : 'Neue Leistung', size: 'small' });
    const start = assessment || newAssessment({ type: 'klassenarbeit' });
    const type = h('select', { id: 'gr-type' }, TYPES.map((t) => h('option', { value: t.key }, t.label)));
    type.value = start.type;
    const title = h('input', { type: 'text', id: 'gr-title', maxLength: 60, autocomplete: 'off', value: assessment ? assessment.title : '', placeholder: 'z. B. Klassenarbeit 1' });
    const date = h('input', { type: 'date', id: 'gr-date', value: start.date });
    const weight = h('select', { id: 'gr-weight' }, WEIGHTS.map((w) => h('option', { value: String(w) }, `${String(w).replace('.', ',')}fach`)));
    weight.value = String(start.weight);
    if (weight.value !== String(start.weight)) { weight.append(h('option', { value: String(start.weight) }, `${String(start.weight).replace('.', ',')}fach`)); weight.value = String(start.weight); }
    let weightTouched = !!assessment;
    weight.addEventListener('change', () => { weightTouched = true; });
    type.addEventListener('change', () => { if (!weightTouched) weight.value = String(typeWeight(type.value)); });
    const err = h('div');
    sh.body.append(field('Art', type), field('Bezeichnung', title, 'Leer lassen für den Namen der Art.'), field('Datum (optional)', date),
      field('Gewichtung', weight, 'Eine Klassenarbeit zählt zum Beispiel doppelt, ein Test einfach.'), err);
    if (assessment) {
      sh.body.append(h('button', {
        class: 'btn danger-outline block', type: 'button',
        onclick: async () => {
          const n = Object.keys(assessment.grades).length;
          if (!(await confirmDialog({ title: 'Leistung löschen?', message: `„${assessment.title}“ wird mit ${plural(n, 'Note', 'Noten')} gelöscht.`, confirmLabel: 'Löschen', danger: true }))) return;
          subject.assessments.splice(subject.assessments.indexOf(assessment), 1);
          if (await save()) { sh.close(); draw(); }
        },
      }, icon('trash', 18), 'Leistung löschen'));
    }
    const ok = async () => {
      const t = title.value.trim() || typeLabel(type.value);
      if (assessment) {
        Object.assign(assessment, { title: t.slice(0, 60), type: type.value, date: date.value, weight: Number(weight.value) });
      } else {
        subject.assessments.push(newAssessment({ title: t, type: type.value, date: date.value, weight: Number(weight.value) }));
      }
      if (await save()) { sh.close(); draw(); }
    };
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), h('button', { class: 'btn primary', type: 'button', onclick: ok }, assessment ? 'Speichern' : 'Anlegen'));
    if (!assessment) title.focus({ preventScroll: true });
  }

  shell(app, {
    title: 'Noten',
    subtitle: cls.name,
    actions: [
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Notentresor jetzt sperren', onclick: () => vault.lock() }, icon('lock')),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Einstellungen der Noten', onclick: () => settingsSheet(app, { data, save, draw }) }, icon('settings')),
    ],
    body: [chips, content],
  });
  draw();
}

// ---------------------------------------------------------------- Einstellungen

async function settingsSheet(app, ctx) {
  const sh = openSheet({ title: 'Noten: Einstellungen' });
  const err = h('div');
  const [auto, step] = await Promise.all([vault.getAutoLock(), db.metaGet(STEP_KEY, DEFAULT_STEP)]);
  const autoSel = h('select', { id: 'gr-auto-lock' }, vault.AUTOLOCK_OPTIONS.map((m) => h('option', { value: String(m) }, m === 1 ? 'Nach 1 Minute' : `Nach ${m} Minuten`)));
  autoSel.value = String(vault.AUTOLOCK_OPTIONS.includes(auto) ? auto : vault.DEFAULT_AUTOLOCK);
  autoSel.addEventListener('change', () => vault.setAutoLock(Number(autoSel.value)).catch((e) => err.append(errorText(e.message))));
  const stepSel = h('select', { id: 'gr-step' }, STEPS.map((v) => h('option', { value: String(v) }, `± ${String(v).replace('.', ',')}`)));
  stepSel.value = String(STEPS.includes(step) ? step : DEFAULT_STEP);
  stepSel.addEventListener('change', async () => { await db.metaSet(STEP_KEY, Number(stepSel.value)); if (ctx) ctx.draw(); else renderGrades(app); });

  const changeBtn = h('button', { class: 'btn block', type: 'button', onclick: () => { sh.close(); changePasswordSheet(); } }, icon('lock', 18), 'Notenpasswort ändern');
  const classBtn = ctx ? h('button', {
    class: 'btn danger-outline block', type: 'button',
    onclick: async () => {
      if (!(await confirmDialog({ title: 'Noten dieser Klasse löschen?', message: `Alle Fächer, Leistungen und Noten der Klasse ${S.cls.name} werden gelöscht. Andere Klassen bleiben unberührt.`, confirmLabel: 'Löschen', danger: true }))) return;
      await vault.deleteClassGrades(S.cls.id);
      ui.subject = '';
      sh.close();
      renderGrades(app);
    },
  }, icon('trash', 18), 'Noten dieser Klasse löschen') : null;
  const vaultBtn = h('button', {
    class: 'btn danger-outline block', type: 'button',
    onclick: async () => { sh.close(); if (await deleteVaultFlow()) renderGrades(app); },
  }, icon('trash', 18), 'Notentresor komplett löschen');

  sh.body.append(
    field('Automatisch sperren', autoSel, 'Nach so langer Zeit ohne Eingabe, oder wenn die App im Hintergrund war, verlangt der Tresor das Passwort erneut.'),
    field('Plus und Minus ändern die Note um', stepSel, 'Beispiel bei ± 0,25: 2+ = 1,75 und 2− = 2,25. Gilt für alle Durchschnitte.'),
    h('hr', { class: 'rule' }),
    changeBtn, classBtn, vaultBtn, err,
    h('div', { class: 'hint-block' },
      h('p', { class: 'hint' }, 'So sind die Noten geschützt: AES-256-GCM mit einem Schlüssel aus deinem Passwort (PBKDF2, 600 000 Runden). Der Schlüssel liegt nur im Arbeitsspeicher und wird beim Sperren verworfen. Auf der Festplatte steht ausschließlich Geheimtext.'),
      h('p', { class: 'hint' }, 'Grenzen: Wer dein Gerät entsperrt in der Hand hält, während der Tresor offen ist, sieht die Noten. Ein kurzes Passwort lässt sich erraten, wenn jemand die Datei kopiert. Wähle deshalb einen langen Satz. Notenpasswort und Zahlencode der App sind zwei getrennte Dinge.'),
      h('p', { class: 'hint' }, 'Noten erscheinen nie im Widget, in Mitteilungen, in Kalenderdateien oder in PDFs. Sicherungen mit Noten sind immer passwortgeschützt.')));
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
}

function changePasswordSheet() {
  const sh = openSheet({ title: 'Notenpasswort ändern', size: 'small' });
  const old = passwordInput('gr-old', 'Aktuelles Passwort', 'current-password');
  const pw = passwordInput('gr-new', 'Neues Passwort');
  const pw2 = passwordInput('gr-new2', 'Neues Passwort wiederholen');
  const err = h('div');
  const go = h('button', { class: 'btn primary', type: 'button' }, 'Ändern');
  const submit = async () => {
    err.replaceChildren();
    if (!old.value) { err.append(errorText('Gib das aktuelle Passwort ein.')); old.focus(); return; }
    const problem = vault.passwordProblem(pw.value);
    if (problem) { err.append(errorText(problem)); pw.focus(); return; }
    if (pw.value !== pw2.value) { err.append(errorText('Die beiden neuen Passwörter sind nicht gleich.')); pw2.focus(); return; }
    go.disabled = true;
    go.textContent = 'Verschlüssele neu …';
    try {
      await vault.changePassword(old.value, pw.value);
      old.value = ''; pw.value = ''; pw2.value = '';
      sh.close();
      toast('Notenpasswort geändert. Alle Noten sind neu verschlüsselt. Sicherungen, die du vorher angelegt hast, brauchen noch das alte Notenpasswort.', { duration: 9000 });
    } catch (e) {
      err.append(errorText(e.message));
      go.disabled = false;
      go.textContent = 'Ändern';
    }
  };
  go.addEventListener('click', submit);
  pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  sh.body.append(field('Aktuelles Passwort', old), field('Neues Passwort', pw, `Mindestens ${vault.MIN_PASSWORD_LEN} Zeichen.`), field('Neues Passwort wiederholen', pw2),
    h('p', { class: 'hint bk-warn' }, 'Auch das neue Passwort lässt sich nicht zurücksetzen.'), err);
  sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), go);
  old.focus({ preventScroll: true });
}

