// Start der App: Routing über die Adresse.
//   #/                      Startmenü (Kopfnoten, Hausaufgaben, Abgabelisten, offene Hausaufgaben)
//   #/klassen               Klassenliste
//   #/hausaufgaben          Hausaufgaben aller Klassen
//   #/abgabe                Abgabelisten: Klasse wählen
//   #/kalender[/monat|woche|tag/<JJJJ-MM-TT>]  Kalender
//   #/aufgaben              Aufgabenliste
//   #/c/<id>/noten          Notenübersicht der Klasse (verschlüsselter Notentresor)
//   #/c/<id>                Unterrichtsansicht;  /hausaufgaben (mit Bereich Hausaufgaben), /auswertung, /verwalten
//   #/c/<id>/abgabe[/<id>]  Abgabelisten einer Klasse / eine Liste

import { h, clear, isAndroidApp } from './util.js';
import { S, loadClass, unloadClass, setFocus, setActiveClass, HW } from './state.js';
import { ASPECT_BY_KEY } from './aspects.js';
import { setOrigin } from './nav.js';
import { open as openDb } from './db.js';
import { initReminders } from './reminders.js';
import { closeAllOverlays, clearToast, toast } from './ui.js';
import { renderStart } from './views/start.js';
import { renderClasses } from './views/classes.js';
import { renderHomeworkPage } from './views/homework.js';
import { renderLive } from './views/live.js';
import { renderEvaluate } from './views/evaluate.js';
import { renderManage } from './views/manage.js';
import { renderLzkList, renderLzkDetail, renderLzkClasses } from './views/lzk.js';
import { renderCalendar } from './views/calendar.js';
import { renderTasks } from './views/tasks.js';
import { renderGrades, leaveGrades } from './views/grades.js';
import { showLock, isLocked } from './views/lock.js';
import { refreshLockState, isLockEnabled, AUTO_LOCK_MS } from './lock.js';
import { initScreen } from './screen.js';

const app = document.getElementById('app');
const APP_NAME = 'Lehrertasche';
let token = 0;

function showFatal(err) {
  console.error(err);
  clear(app);
  app.append(
    h('main', { class: 'page' },
      h('section', { class: 'empty' },
        h('h2', {}, 'Die App konnte nicht starten'),
        h('p', {}, err && err.message ? err.message : 'Unbekannter Fehler.'),
        h('p', {}, 'Im privaten Modus mancher Browser ist der lokale Speicher gesperrt. Öffne die App in einem normalen Browserfenster.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => location.reload() }, 'Neu laden'))),
  );
}

async function route() {
  const my = ++token;
  closeAllOverlays();
  clearToast();
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (!(parts[0] === 'c' && parts[2] === 'noten')) leaveGrades(); // Bildschirmschutz der Noten zurücknehmen
  try {
    if (parts[0] === 'c' && parts[1]) {
      const ok = await loadClass(parts[1]);
      if (my !== token) return;
      if (!ok) {
        location.replace('#/');
        return;
      }
      setActiveClass(parts[1]).catch(() => {}); // das Startmenü merkt sich die zuletzt geöffnete Klasse
      const sub = parts[2];
      const current = () => my === token;
      document.title = `${S.cls.name} – ${APP_NAME}`;
      if (sub === 'auswertung') renderEvaluate(app);
      else if (sub === 'verwalten') renderManage(app);
      else if (sub === 'noten') { await renderGrades(app, current); if (my !== token) return; }
      else if (sub === 'abgabe') {
        if (parts[3]) await renderLzkDetail(app, parts[3], current);
        else await renderLzkList(app, current);
        if (my !== token) return;
      } else {
        if (sub === 'hausaufgaben') {
          await setFocus(HW).catch(() => {}); // öffnet direkt den Reiter "Hausaufgaben"
        } else if (ASPECT_BY_KEY[S.ui.focus] && ASPECT_BY_KEY[S.ui.focus].extra) {
          await setFocus(S.ui.lastKopf).catch(() => {}); // "Kopfnoten" öffnet immer den Reiter Kopfnoten
        }
        if (my !== token) return;
        renderLive(app);
      }
    } else {
      unloadClass();
      const current = () => my === token;
      const page = parts[0];
      if (page === 'klassen') { setOrigin('klassen'); await renderClasses(app, current); document.title = `Klassen – ${APP_NAME}`; }
      else if (page === 'hausaufgaben') { setOrigin('hausaufgaben'); await renderHomeworkPage(app, current); document.title = `Hausaufgaben – ${APP_NAME}`; }
      else if (page === 'abgabe') { setOrigin('abgabe'); await renderLzkClasses(app, current); document.title = `Abgabelisten – ${APP_NAME}`; }
      else if (page === 'kalender') { await renderCalendar(app, current, parts.slice(1)); }
      else if (page === 'aufgaben') { await renderTasks(app, current); document.title = `Aufgaben – ${APP_NAME}`; }
      else { setOrigin(null); await renderStart(app, current); document.title = APP_NAME; }
      if (my !== token) return;
    }
    window.scrollTo(0, 0);
    app.classList.remove('route-enter');
    void app.offsetWidth; // Übergang neu starten
    app.classList.add('route-enter');
  } catch (e) {
    if (my === token) showFatal(e);
  }
}

async function boot() {
  try {
    await openDb();
  } catch (e) {
    showFatal(e);
    return;
  }
  try {
    await refreshLockState();
    if (isLockEnabled()) await showLock(); // erst nach dem richtigen Code werden Daten angezeigt
  } catch (e) {
    showFatal(e);
    return;
  }
  window.addEventListener('hashchange', route);
  // Die Kopfzeile bekommt einen Schatten, sobald darunter etwas vorbeiscrollt
  window.addEventListener('scroll', () => document.body.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
  await route();
  registerServiceWorker();
  initReminders();
  initAutoLock();
  initScreen().catch(() => {}); // Bildschirm anlassen (abschaltbar im Startmenü)
}

/** Sperrt die App wieder, wenn sie länger als AUTO_LOCK_MS im Hintergrund war. Im Hintergrund wird der Inhalt verdeckt. */
function initAutoLock() {
  let hiddenAt = null;
  document.addEventListener('visibilitychange', () => {
    if (!isLockEnabled()) {
      hiddenAt = null;
      document.body.classList.remove('covered');
      return;
    }
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      document.body.classList.add('covered');
      return;
    }
    document.body.classList.remove('covered');
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
    hiddenAt = null;
    if (away >= AUTO_LOCK_MS && !isLocked()) showLock();
  });
}

function registerServiceWorker() {
  // In der Android-App liegen alle Dateien ohnehin auf dem Gerät: kein Service Worker nötig.
  if (isAndroidApp()) return;
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker nicht registriert:', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return; // erste Installation: nichts melden
    toast('Eine neue Version der App ist bereit.', { action: 'Neu laden', onAction: () => location.reload(), duration: 15000 });
  });
}

boot();
