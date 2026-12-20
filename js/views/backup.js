// Sicherung (mit Passwort verschlüsselbar), Wiederherstellung und Datenschutzhinweis.

import { h, saveFile, deDateTime, isoDate, plural } from '../util.js';
import { buildBackup, markBackup, lastBackupAt, validateBackup, restoreBackup, backupEncryptPref, setBackupEncryptPref } from '../state.js';
import { vaultExists, planVaultRestore, lock as lockVault } from '../vault.js';
import { openSheet, confirmDialog, toast, icon, errorText, field } from '../ui.js';
import {
  cryptoSupported, encryptText, decryptEnvelope, isEncryptedBackup, passwordProblem, MIN_PASSWORD_LEN, MAX_PASSWORD_LEN,
} from '../backup-crypto.js';

/**
 * Erstellt die Sicherungsdatei. Mit password wird sie verschlüsselt und zur Kontrolle sofort wieder entschlüsselt.
 * Gibt den Status von saveFile zurück ('cancelled' = nichts gespeichert).
 */
export async function downloadBackup({ password = '' } = {}) {
  const data = await buildBackup();
  // Noten verlassen das Gerät nie ohne Passwortschutz. Sie sind zwar schon mit dem Notenpasswort verschlüsselt,
  // die Sicherungsdatei bekommt aber zusätzlich ein eigenes Passwort.
  if (data.vault.length && !password) throw new Error('Diese Sicherung enthält Noten und muss mit einem Passwort verschlüsselt werden.');
  const json = JSON.stringify(data);
  const day = isoDate(new Date());
  let text = json;
  let name = `Lehrertasche-Sicherung_${day}.json`;
  if (password) {
    const envelope = await encryptText(json, password);
    if ((await decryptEnvelope(envelope, password)) !== json) throw new Error('Die Verschlüsselung konnte nicht überprüft werden. Es wurde nichts gespeichert.');
    text = JSON.stringify(envelope);
    name = `Lehrertasche-Sicherung_${day}_verschluesselt.json`;
  }
  const blob = new Blob([text], { type: 'application/json' });
  let status = await saveFile(blob, name, { shareType: 'text/plain' });
  if (status === 'needs-gesture') status = await saveFile(blob, name, { forceDownload: true });
  if (status !== 'cancelled') await markBackup();
  return status;
}

const passwordInput = (id, label) => h('input', {
  type: 'password', id, autocomplete: 'new-password', autocapitalize: 'off', autocorrect: 'off', spellcheck: false, maxLength: MAX_PASSWORD_LEN, 'aria-label': label,
});

/**
 * Fragt das Passwort einer verschlüsselten Sicherung ab. Bei falschem Passwort bleibt der Dialog offen.
 * Gibt die entschlüsselten Daten (Objekt) zurück oder null, wenn der Nutzer abbricht.
 */
function promptDecrypt(envelope) {
  return new Promise((resolve) => {
    let result = null;
    const sh = openSheet({ title: 'Passwort eingeben', size: 'small', onClose: () => resolve(result) });
    const pw = passwordInput('bk-open-pw', 'Passwort der Sicherung');
    const err = h('div');
    const go = h('button', { class: 'btn primary', type: 'button' }, 'Entschlüsseln');
    const submit = async () => {
      err.replaceChildren();
      if (!pw.value) { err.append(errorText('Gib das Passwort ein.')); pw.focus(); return; }
      go.disabled = true;
      go.textContent = 'Entschlüssele …';
      try {
        result = JSON.parse(await decryptEnvelope(envelope, pw.value));
        pw.value = '';
        sh.close();
      } catch (e) {
        err.append(errorText(e instanceof SyntaxError ? 'Die entschlüsselte Datei ist keine gültige Sicherung.' : e.message));
        go.disabled = false;
        go.textContent = 'Entschlüsseln';
        pw.focus();
        pw.select();
      }
    };
    go.addEventListener('click', submit);
    pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    sh.body.append(
      h('p', { class: 'dialog-text' }, 'Diese Sicherung ist mit einem Passwort verschlüsselt. Gib das Passwort ein, das du beim Sichern festgelegt hast.'),
      field('Passwort', pw),
      err,
    );
    sh.setActions(h('button', { class: 'btn', type: 'button', onclick: () => sh.close() }, 'Abbrechen'), go);
    pw.focus({ preventScroll: true });
  });
}

export async function openBackupSheet({ onChanged = () => {} } = {}) {
  const sh = openSheet({ title: 'Sichern und wiederherstellen' });
  const [last, pref, hasGrades] = await Promise.all([lastBackupAt(), backupEncryptPref(), vaultExists()]);
  const supported = cryptoSupported();
  const status = h('p', { class: `backup-status${last ? '' : ' warn'}` }, last ? `Letzte Sicherung: ${deDateTime(last)}` : 'Noch keine Sicherung erstellt.');
  const err = h('div');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });

  // ---- Verschlüsseln
  const encBox = h('input', { type: 'checkbox', id: 'bk-enc', checked: supported && (pref !== false || hasGrades), disabled: !supported || hasGrades });
  const encRow = h('label', { class: `check-row top${supported ? '' : ' disabled'}`, for: 'bk-enc' }, encBox,
    h('span', { class: 'switch-text' },
      h('strong', {}, 'Mit Passwort verschlüsseln'),
      h('span', { class: 'hint' }, !supported ? 'In diesem Browser nicht verfügbar. Öffne die App über https://.' : hasGrades ? 'Pflicht, weil ein Notentresor angelegt ist. Noten gelangen nie ohne Passwortschutz in eine Datei.' : 'Empfohlen. Die Datei enthält die Namen der Kinder.')));
  const pw = passwordInput('bk-pw', 'Passwort');
  const pw2 = passwordInput('bk-pw2', 'Passwort wiederholen');
  const showBox = h('input', { type: 'checkbox', id: 'bk-show' });
  showBox.addEventListener('change', () => { pw.type = showBox.checked ? 'text' : 'password'; pw2.type = pw.type; });
  const pwBlock = h('div', { class: 'stack bk-pw' },
    field('Passwort', pw, `Mindestens ${MIN_PASSWORD_LEN} Zeichen.`),
    field('Passwort wiederholen', pw2),
    h('label', { class: 'check-row', for: 'bk-show' }, showBox, h('span', {}, 'Passwort anzeigen')),
    h('p', { class: 'hint bk-warn' }, 'Das Passwort wird nirgends gespeichert und lässt sich nicht zurücksetzen. Ohne Passwort ist die Sicherung für immer unlesbar. Notiere es dir an einem sicheren Ort.'));
  const plainHint = h('p', { class: 'hint bk-warn' }, 'Ohne Passwort kann jeder, der die Datei hat, alle Namen und Beobachtungen lesen.');
  const syncEnc = () => { pwBlock.hidden = !encBox.checked; plainHint.hidden = encBox.checked; };
  encBox.addEventListener('change', syncEnc);
  syncEnc();

  const saveLabel = h('span', {}, 'Sicherung herunterladen');
  const saveBtn = h('button', { class: 'btn primary block', type: 'button' }, icon('download', 18), saveLabel);
  const save = async () => {
    err.replaceChildren();
    let password = '';
    if (encBox.checked) {
      const problem = passwordProblem(pw.value);
      if (problem) { err.append(errorText(problem)); pw.focus(); return; }
      if (pw.value !== pw2.value) { err.append(errorText('Die beiden Passwörter sind nicht gleich.')); pw2.focus(); return; }
      password = pw.value;
    }
    setBackupEncryptPref(encBox.checked).catch(() => {});
    saveBtn.disabled = true;
    saveLabel.textContent = password ? 'Verschlüssele …' : 'Speichere …';
    try {
      const result = await downloadBackup({ password });
      if (result === 'cancelled') return;
      pw.value = '';
      pw2.value = '';
      toast(result === 'shared' ? 'Sicherung gespeichert.' : 'Sicherung heruntergeladen.');
      sh.close();
      onChanged();
    } catch (e) {
      err.append(errorText(`Sicherung fehlgeschlagen: ${e.message}`));
    } finally {
      saveBtn.disabled = false;
      saveLabel.textContent = 'Sicherung herunterladen';
    }
  };
  saveBtn.addEventListener('click', save);
  pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });

  // ---- Wiederherstellen
  file.addEventListener('change', async () => {
    err.replaceChildren();
    const f = file.files && file.files[0];
    file.value = '';
    if (!f) return;
    try {
      let raw = JSON.parse(await f.text());
      if (isEncryptedBackup(raw)) {
        raw = await promptDecrypt(raw);
        if (raw === null) return; // abgebrochen
      }
      const data = validateBackup(raw);
      const vaultPlan = await planVaultRestore(data.vault);
      const gradeClasses = vaultPlan.records.filter((r) => r.id.startsWith('class:')).length;
      const gradeNote = {
        restore: `Sie enthält außerdem verschlüsselte Noten (${plural(gradeClasses, 'Klasse', 'Klassen')}). Zum Lesen brauchst du das Notenpasswort, das beim Anlegen galt.`,
        same: `Sie enthält außerdem verschlüsselte Noten (${plural(gradeClasses, 'Klasse', 'Klassen')}) aus dem Notentresor dieses Geräts. Die Noten der Klassen in der Sicherung werden mit der Sicherung abgeglichen.`,
        conflict: 'Sie enthält Noten aus einem anderen Notentresor. Auf diesem Gerät gibt es schon einen, deshalb werden diese Noten NICHT übernommen. Möchtest du sie übernehmen, lösche zuerst den Notentresor auf diesem Gerät (Noten, Zahnrad).',
        none: '',
      }[vaultPlan.mode];
      const ok = await confirmDialog({
        title: 'Sicherung wiederherstellen?',
        message: [
          `Die Datei enthält ${plural(data.classes.length, 'Klasse', 'Klassen')}, ${plural(data.students.length, 'Kind', 'Kinder')}, ${plural(data.observations.length, 'Beobachtung', 'Beobachtungen')}, ${plural(data.events.length, 'Termin', 'Termine')} und ${plural(data.tasks.length, 'Aufgabe', 'Aufgaben')}.`,
          gradeNote,
          'Vorhandene Daten bleiben erhalten. Einträge, die in beiden vorkommen, werden mit der Sicherung abgeglichen.',
        ].filter(Boolean),
        confirmLabel: 'Wiederherstellen',
      });
      if (!ok) return;
      lockVault(); // zwischengespeicherte Noten verwerfen, die Datensätze ändern sich
      await restoreBackup(data);
      toast('Sicherung wiederhergestellt.');
      sh.close();
      onChanged();
    } catch (e) {
      err.append(errorText(e instanceof SyntaxError ? 'Die Datei ist keine gültige Sicherung.' : e.message));
    }
  });

  sh.body.append(
    h('p', { class: 'dialog-text' }, 'Alle Daten liegen nur auf diesem Gerät. Mit einer Sicherung kannst du sie auf ein anderes Gerät übertragen oder nach einem Verlust zurückholen.'),
    status,
    h('div', { class: 'stack' },
      encRow,
      pwBlock,
      plainHint,
      saveBtn,
      h('button', { class: 'btn block', type: 'button', onclick: () => file.click() }, icon('upload', 18), 'Sicherung wiederherstellen'),
    ),
    file,
    err,
    h('p', { class: 'hint' }, 'Lade Sicherungsdateien nie in ein öffentliches Verzeichnis hoch, auch nicht in ein GitHub-Repository, selbst wenn sie verschlüsselt sind.'),
  );
  return sh;
}

export function openPrivacySheet() {
  const sh = openSheet({ title: 'Datenschutz' });
  sh.body.append(
    h('p', { class: 'dialog-text' }, 'Namen, Beobachtungen, Abgabelisten, Termine und Aufgaben werden ausschließlich im Speicher dieses Geräts abgelegt. Die App sendet nichts an einen Server und nutzt weder Tracking noch Cookies.'),
    h('p', { class: 'dialog-text' }, 'Auf GitHub liegt nur der Programmcode, keine Daten von Kindern.'),
    h('p', { class: 'dialog-text' }, 'Namen von Schülerinnen und Schülern sind personenbezogene Daten. Klär mit deiner Schulleitung oder dem Datenschutzbeauftragten, ob du sie auf diesem Gerät speichern darfst. Vornamen oder Kürzel genügen für die App.'),
    h('p', { class: 'dialog-text' }, 'Sicherungsdateien kannst du mit einem Passwort verschlüsseln (empfohlen). Das Passwort wird nirgends gespeichert und lässt sich nicht zurücksetzen.'),
    h('p', { class: 'dialog-text' }, 'Noten liegen nur verschlüsselt im Speicher (Notentresor mit eigenem Passwort, AES-256). Sie erscheinen weder im Widget noch in Mitteilungen, Kalenderdateien oder PDF-Ausdrucken. Sicherungen mit Noten sind immer passwortgeschützt.'),
    h('p', { class: 'dialog-text' }, 'Wenn du den Browserspeicher löschst oder das Gerät zurücksetzt, sind die Daten weg. Erstelle deshalb regelmäßig eine Sicherung.'),
  );
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Verstanden'));
  return sh;
}
