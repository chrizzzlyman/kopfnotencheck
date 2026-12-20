// Dialog "Erinnerungen": was auf diesem Gerät möglich ist und wie man es einschaltet.

import { h, saveFile, isIOS, androidBridge, isAndroidApp, plural } from '../util.js';
import { openSheet, toast, icon, errorText } from '../ui.js';
import {
  support, permission, getSettings, setBadge, setMorningPush, sendTestNotification, updateBadge, buildReminderIcs, syncWidget,
  getAgendaSettings, setHideTitles, setAgendaPush, sendAgendaTest, ensureReminderPermission,
} from '../reminders.js';

/** Abschnitt "Widget" in der Android-App: Widget hinzufügen und Stand neu übergeben. */
function widgetSection(err) {
  const add = h('button', {
    class: 'btn primary block',
    type: 'button',
    onclick: async () => {
      err.replaceChildren();
      let asked = false;
      try {
        const bridge = androidBridge();
        asked = !!(bridge && typeof bridge.pinWidget === 'function' && bridge.pinWidget());
        await syncWidget();
      } catch (e) {
        err.append(errorText(`Das Widget konnte nicht angefragt werden: ${e.message}`));
        return;
      }
      toast(asked
        ? 'Dein Startbildschirm fragt, ob das Widget hinzugefügt werden soll.'
        : 'Halte eine freie Stelle auf dem Startbildschirm gedrückt, wähle „Widgets“ und dann „Kopfnoten“.', { duration: 8000 });
    },
  }, icon('plus', 18), 'Widget zum Startbildschirm hinzufügen');
  const refresh = h('button', {
    class: 'btn block',
    type: 'button',
    onclick: async () => {
      err.replaceChildren();
      const n = await syncWidget();
      if (n === null) err.append(errorText('Das Widget konnte nicht aktualisiert werden.'));
      else toast(n === 0 ? 'Widget aktualisiert: keine offenen Hausaufgaben.' : `Widget aktualisiert: ${plural(n, 'Kind', 'Kinder')} mit offenen Hausaufgaben.`);
    },
  }, icon('check', 18), 'Widget jetzt aktualisieren');
  return h('div', { class: 'stack' },
    h('h3', { class: 'sub-title' }, 'Widget auf dem Startbildschirm'),
    h('p', { class: 'hint' }, 'Das Widget zeigt, welche Kinder noch offene Hausaufgaben haben, mit Vorname und Initial des Nachnamens, dazu die Klasse und wie lange der älteste Eintrag offen ist. Es aktualisiert sich bei jeder Änderung in der App. Die Namen sind dann für alle sichtbar, die auf dein Display schauen.'),
    add,
    refresh);
}

/** Abschnitt "Termine und Aufgaben": Erlaubnis, Titel verbergen, Test und ehrliche Hinweise zur Zuverlässigkeit. */
async function agendaSection(err) {
  const android = isAndroidApp();
  const bridge = androidBridge();
  const settings = await getAgendaSettings();
  const state = () => {
    const p = bridge && typeof bridge.notificationPermission === 'function' ? bridge.notificationPermission() : permission();
    if (p === 'granted') return android && bridge && typeof bridge.exactAlarmsAllowed === 'function' && !bridge.exactAlarmsAllowed()
      ? 'Mitteilungen sind erlaubt. Android darf Alarme aber nur ungefähr zur Minute auslösen (Einstellungen, Apps, Lehrertasche, „Alarme und Erinnerungen“).'
      : 'Mitteilungen sind erlaubt.';
    if (p === 'denied') return 'Mitteilungen sind für diese App gesperrt. Das lässt sich nur in den Einstellungen des Geräts ändern.';
    if (p === 'unsupported') return 'Dieses Gerät oder dieser Browser unterstützt keine Mitteilungen.';
    return 'Noch nicht erlaubt. Beim ersten Termin mit Erinnerung fragt das Gerät danach.';
  };
  const line = h('p', { class: 'hint', id: 'agenda-state' }, state());
  const ask = h('button', {
    class: 'btn block', type: 'button',
    onclick: async () => {
      err.replaceChildren();
      await ensureReminderPermission({ askOnce: false });
      line.textContent = state();
    },
  }, icon('bell', 18), 'Mitteilungen erlauben');
  const hide = h('input', { type: 'checkbox', id: 'rem-hide', checked: settings.hideTitles });
  hide.addEventListener('change', async () => { await setHideTitles(hide.checked); });
  const test = h('button', {
    class: 'btn block', type: 'button',
    onclick: async () => {
      err.replaceChildren();
      try { await sendAgendaTest(); } catch (e) { err.append(errorText(e.message)); }
      line.textContent = state();
    },
  }, icon('check', 18), 'Testmitteilung senden');

  const sup = support();
  const bgRow = !android && sup.periodic
    ? (() => {
      const box = h('input', { type: 'checkbox', id: 'rem-agenda-bg', checked: settings.agendaPush });
      box.addEventListener('change', async () => {
        err.replaceChildren();
        box.disabled = true;
        try { await setAgendaPush(box.checked); } catch (e) { box.checked = !box.checked; err.append(errorText(e.message)); }
        box.disabled = false;
      });
      return h('div', { class: 'switch-row' }, h('label', { class: 'check-row', for: 'rem-agenda-bg' }, box,
        h('span', { class: 'switch-text' }, h('strong', {}, 'Auch bei geschlossener App versuchen'), h('span', { class: 'hint' }, 'Chrome weckt die installierte App gelegentlich im Hintergrund. Der Browser bestimmt, wann. Deshalb kann eine Erinnerung zu spät kommen oder ausfallen.'))));
    })()
    : null;

  const reliability = android
    ? 'Die App stellt für die nächste Erinnerung einen Alarm im Android-System. Er löst auch bei geschlossener App aus und wird nach einem Neustart des Geräts neu gestellt. Manche Hersteller beenden Apps im Hintergrund oder verzögern Alarme (Akku-Optimierung). Nimm die Lehrertasche dort gegebenenfalls aus der Akku-Optimierung aus.'
    : 'Im Browser kann sich die App nur melden, solange sie geöffnet ist (oder gelegentlich im Hintergrund, siehe oben). Auf iPhone und iPad gibt es das nur bei geöffneter App. Zuverlässig ist der Weg über die Kalender-App: Termine als .ics-Datei speichern und dort öffnen (Kalender, Zahnrad).';

  return h('div', { class: 'stack' },
    h('h3', { class: 'sub-title' }, 'Termine und Aufgaben'),
    h('p', { class: 'hint' }, 'Im Termin oder in der Aufgabe stellst du die Erinnerung ein. Die Mitteilung zeigt Titel, Datum, Uhrzeit und Klasse, aber keine Namen von Kindern.'),
    line,
    permission() === 'granted' && !android ? null : ask,
    h('div', { class: 'switch-row' }, h('label', { class: 'check-row', for: 'rem-hide' }, hide,
      h('span', { class: 'switch-text' }, h('strong', {}, 'Titel in Mitteilungen verbergen'), h('span', { class: 'hint' }, 'Es steht nur „Termin“ oder „Aufgabe“ mit Datum und Uhrzeit dort. Gut, wenn andere dein Display sehen.')))),
    bgRow,
    test,
    h('p', { class: 'hint' }, reliability));
}

export async function openRemindersSheet() {
  const sh = openSheet({ title: 'Erinnerungen' });
  const android = isAndroidApp();
  const sup = support();
  const settings = await getSettings();
  const err = h('div');

  const permText = () => {
    const p = permission();
    if (p === 'granted') return 'Mitteilungen sind erlaubt.';
    if (p === 'denied') return 'Mitteilungen sind für diese App gesperrt. Das lässt sich nur in den Einstellungen des Geräts oder Browsers ändern.';
    if (p === 'unsupported') return 'Dieses Gerät oder dieser Browser unterstützt keine Mitteilungen.';
    return 'Beim Einschalten fragt das Gerät nach der Erlaubnis für Mitteilungen.';
  };
  const permLine = h('p', { class: 'hint' }, permText());

  const row = (id, label, sub, checked, disabled, onToggle) => {
    const box = h('input', { type: 'checkbox', id, checked, disabled });
    box.addEventListener('change', async () => {
      err.replaceChildren();
      box.disabled = true;
      try {
        await onToggle(box.checked);
      } catch (e) {
        box.checked = !box.checked;
        err.append(errorText(e.message));
      }
      box.disabled = false;
      permLine.textContent = permText();
    });
    return h('div', { class: `switch-row${disabled ? ' disabled' : ''}` },
      h('label', { class: 'check-row', for: id }, box, h('span', { class: 'switch-text' }, h('strong', {}, label), h('span', { class: 'hint' }, sub))));
  };

  const badgeSub = sup.badge
    ? 'Die Zahl der offenen Hausaufgaben steht am App-Symbol. Sie wird aktualisiert, sobald du etwas änderst, und bleibt auch nach dem Schließen stehen.'
    : isIOS()
      ? 'Dafür muss die App auf dem Home-Bildschirm liegen (iOS 16.4 oder neuer): Teilen, dann „Zum Home-Bildschirm“.'
      : 'Auf diesem Gerät oder in diesem Browser nicht verfügbar.';
  const pushSub = sup.periodic
    ? 'Am Schulmorgen eine Mitteilung mit der Anzahl offener Hausaufgaben, ohne Namen. Der Browser entscheidet, wann er die App kurz weckt. Deshalb ist das nicht garantiert. Funktioniert nur bei installierter App.'
    : 'Nur mit Chrome auf Android oder am Computer bei installierter App möglich. Auf iPad und iPhone gibt es das nicht.';

  const time = h('input', { type: 'time', value: '07:30', id: 'rem-time', 'aria-label': 'Uhrzeit der Erinnerung' });
  const icsBtn = h('button', {
    class: 'btn block',
    type: 'button',
    onclick: async () => {
      err.replaceChildren();
      try {
        const url = android ? '' : location.href.split('#')[0]; // in der Android-App gibt es keine öffnbare Adresse
        const ics = buildReminderIcs({ time: time.value || '07:30', url });
        const blob = new Blob([ics], { type: 'text/calendar' });
        let status = await saveFile(blob, 'Erinnerung-Hausaufgaben.ics', { shareType: 'text/calendar' });
        if (status === 'needs-gesture') status = await saveFile(blob, 'Erinnerung-Hausaufgaben.ics', { forceDownload: true });
        if (status === 'cancelled') return;
        toast('Kalenderdatei gespeichert. Öffne sie, um den Termin zu übernehmen.', { duration: 6000 });
      } catch (e) {
        err.append(errorText(`Konnte die Datei nicht erstellen: ${e.message}`));
      }
    },
  }, icon('download', 18), 'Kalender-Erinnerung laden');

  const testBtn = h('button', {
    class: 'btn block',
    type: 'button',
    onclick: async () => {
      err.replaceChildren();
      try {
        await sendTestNotification();
        permLine.textContent = permText();
      } catch (e) {
        err.append(errorText(e.message));
        permLine.textContent = permText();
      }
    },
  }, icon('bell', 18), 'Testmitteilung senden');

  const calendarHint = android
    ? 'Die Kalender-App deines Geräts meldet sich Montag bis Freitag zur gewählten Uhrzeit mit „Offene Hausaufgaben prüfen“. Der Termin enthält keine Namen. Speichere die Datei und öffne sie danach in der Kalender-App.'
    : 'Das ist die zuverlässigste Art. Die Kalender-App deines Geräts meldet sich Montag bis Freitag zur gewählten Uhrzeit mit „Offene Hausaufgaben prüfen“ und einem Link zur App. Der Termin enthält keine Namen.';

  const agenda = await agendaSection(err);
  sh.body.append(...[
    agenda,
    h('hr', { class: 'rule' }),
    h('h3', { class: 'sub-title' }, 'Offene Hausaufgaben'),
    h('p', { class: 'dialog-text' }, 'Offene Hausaufgaben stehen immer im Startmenü. Zusätzlich kannst du dich erinnern lassen:'),
    android ? widgetSection(err) : null,
    android ? h('hr', { class: 'rule' }) : null,
    h('div', { class: 'stack' },
      h('h3', { class: 'sub-title' }, 'Im Kalender'),
      h('p', { class: 'hint' }, calendarHint),
      h('div', { class: 'field' }, h('label', { for: 'rem-time' }, 'Uhrzeit'), time),
      icsBtn),
    android ? null : h('hr', { class: 'rule' }),
    android ? null : h('div', { class: 'stack' },
      h('h3', { class: 'sub-title' }, 'In der App'),
      row('rem-badge', 'Zahl am App-Symbol', badgeSub, settings.badge, !sup.badge, async (on) => { await setBadge(on); }),
      row('rem-push', 'Mitteilung am Schulmorgen', pushSub, settings.push, !sup.periodic, async (on) => { await setMorningPush(on); await updateBadge(); }),
      permLine,
      sup.notify ? testBtn : null),
    err,
    h('p', { class: 'hint' }, 'Alle Erinnerungen entstehen auf deinem Gerät. Es wird kein Server genutzt und es werden keine Namen übertragen.'),
  ].filter(Boolean));
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
  return sh;
}
