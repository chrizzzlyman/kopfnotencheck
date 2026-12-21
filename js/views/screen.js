// Fenster "Bildschirm": Bildschirm anlassen, solange die App benutzt wird.

import { h } from '../util.js';
import { openSheet, errorText } from '../ui.js';
import { isKeepOn, setKeepOn, screenSupported, IDLE_MS } from '../screen.js';

export function openScreenSheet() {
  const sh = openSheet({ title: 'Bildschirm', size: 'small' });
  const supported = screenSupported();
  const err = h('div');

  const box = h('input', { type: 'checkbox', id: 'scr-keep', checked: supported && isKeepOn(), disabled: !supported });
  box.addEventListener('change', async () => {
    err.replaceChildren();
    box.disabled = true;
    try {
      await setKeepOn(box.checked);
    } catch (e) {
      box.checked = !box.checked;
      err.append(errorText(`Nicht gespeichert: ${e.message}`));
    }
    box.disabled = false;
  });

  const minutes = IDLE_MS / 60000;
  sh.body.append(
    h('div', { class: `switch-row${supported ? '' : ' disabled'}` },
      h('label', { class: 'check-row', for: 'scr-keep' }, box,
        h('span', { class: 'switch-text' },
          h('strong', {}, 'Bildschirm anlassen'),
          h('span', { class: 'hint' }, `Solange du die App benutzt, dunkelt das Gerät nicht ab und sperrt sich nicht. Nach ${minutes} Minuten ohne Berührung gibt die App den Bildschirm wieder frei, dann gilt die normale Zeitsperre des Geräts.`)))),
    supported
      ? h('p', { class: 'hint' }, 'Gilt nur, solange die App offen ist. Verlässt du sie, sperrt sich das Gerät wie gewohnt. Die Helligkeit regelt weiterhin das Gerät.')
      : h('p', { class: 'hint' }, 'Dieser Browser kann den Bildschirm nicht wachhalten. In aktuellen Versionen von Chrome, Edge und Safari sowie in der Android-App geht es. Bis dahin hilft nur die Bildschirmzeit in den Einstellungen des Geräts.'),
    err,
  );
  sh.setActions(h('button', { class: 'btn primary', type: 'button', onclick: () => sh.close() }, 'Fertig'));
}
