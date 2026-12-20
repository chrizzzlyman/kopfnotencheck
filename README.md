# Lehrertasche

Eine kleine App für Lehrkräfte. Sie hat drei Bereiche, die du im **Startmenü** wählst:

- **Kopfnoten beobachten:** Beobachtungen zu **Mitarbeit** und **Verhalten** im Unterricht mit einem Tipp festhalten und später als PDF dokumentieren. Die 13 Schwerpunkte stammen aus den Bewertungsmatrizen *Mitarbeit* und *Verhalten* (Stand 05.08.2025).
- **Hausaufgaben:** vergessene Hausaufgaben zählen, mit genauem Datum festhalten und als nachgeholt abhaken. Die offenen stehen direkt im Startmenü.
- **Abgabelisten:** für jede Lernzielkontrolle eine Liste je Klasse. Beim Einsammeln tippst du auf den Namen, wer abgegeben hat. Wer fehlt, siehst du sofort.

Die App läuft komplett auf dem Gerät, als Web-App (iPad, iPhone, Android, Laptop) oder als **Android-App mit Widget**. **Alle Daten bleiben auf dem Gerät.** Es gibt keinen Server, kein Konto und kein Tracking.

## So funktioniert die Bedienung

1. **Startmenü:** Drei große Kacheln: *Kopfnoten beobachten*, *Hausaufgaben*, *Abgabelisten*. Jede zeigt kurz den Stand (z. B. „7 offen“). Darunter stehen die **offenen Hausaufgaben**, die älteste zuerst, mit genauem Datum. Ein Tipp auf **Nachgeholt** hakt sie ab (mit „Rückgängig“). Nach einer Woche färbt sich die Angabe gelb. Beim ersten Start, solange es noch keine Klasse gibt, steht dort nur die Aufforderung, eine Klasse anzulegen.
2. **Klasse anlegen** (Kopfnoten beobachten → Klassen): Name, Namen der Kinder (eine Zeile pro Kind, auch aus einer Tabelle einfügbar) und ein erster Beobachtungszeitraum (z. B. Halbjahr).
3. **Im Unterricht (Fokus-Modus):** Oben wählst du den Schwerpunkt, zum Beispiel *Beteiligung*. Unter dem Schwerpunkt steht, was ein **+** und was ein **−** bedeutet. Bei jedem Kind tippst du auf **+** oder **−**. Jeder Tipp zeichnet einen Strich in die Strichliste über dem Button. So siehst du auf einen Blick, wen du noch nicht beobachtet hast.
4. **Vertippt?** Direkt nach dem Tipp erscheint unten „Rückgängig“.
5. **Hausaufgaben:**
   - Im Startmenü öffnet die Kachel *Hausaufgaben* eine Übersicht aller offenen Hausaufgaben aller Klassen. Mit dem Klassenfilter siehst du nur eine Klasse. Darunter wählst du eine Klasse, um **eine vergessene Hausaufgabe einzutragen**. Die Klasse öffnet sich dann gleich im Bereich *Hausaufgaben*.
   - In der Klasse hat jedes Kind zwei Buttons: **Vergessen** (rot) und **✓** (grün, nachgeholt). *Vergessen* merkt sich Tag und Uhrzeit und legt die Hausaufgabe als **offen** an. ✓ hakt die **älteste offene** Hausaufgabe des Kindes ab. Links steht die Strichliste der nachgeholten (grün), rechts die der offenen (rot). Am Tab zeigt eine Zahl, wie viele Hausaufgaben in der Klasse noch offen sind.
   - Im Kind-Detail steht jeder Eintrag mit Wochentag, Datum und Uhrzeit sowie dem Datum des Nachholens. Dort kannst du Einträge als nachgeholt markieren, wieder öffnen, mit Notiz versehen oder löschen.
   - Der Zähler steht in Auswertung und PDF in einer eigenen Spalte (mit „davon offen“) und fließt **nicht** in „Gesamt“ ein, damit die Zählung der Matrix-Schwerpunkte sauber bleibt.
6. **Abgabelisten:** Die Kachel *Abgabelisten* führt zur Klassenwahl, dort steht je Klasse, wie viele Listen es gibt und wie viele noch unvollständig sind. In der Klasse legst du für jede Lernzielkontrolle eine Liste an (Name und Datum). Beim Einsammeln tippst du auf den Namen des Kindes. Die Zeile zeigt „abgegeben“ mit Tag und Uhrzeit. Oben steht „3 von 28 abgegeben“ und wer fehlt. Mit *Nur fehlende* blendest du alle anderen aus. Ein zweiter Tipp nimmt die Abgabe zurück. Die Listen sind auch über das Symbol in der Kopfzeile einer Klasse erreichbar.
7. **Erinnerungen** (Glocke oben im Startmenü): siehe unten.
8. **Sonderfälle:** Tipp auf den Namen öffnet alle 13 Schwerpunkte des Kindes mit + und − sowie den Hausaufgaben-Zähler, den Verlauf aller Beobachtungen und die Möglichkeit, Notizen anzufügen oder Einträge zu löschen.
9. **Auswertung:** Tabelle aller Kinder und Schwerpunkte mit Zählern und einem kleinen Tendenz-Balken. Mit „Wenigste zuerst“ findest du die Kinder, die du länger nicht beobachtet hast. Die App schlägt **keine Note** vor. Die Bewertung bleibt deine Entscheidung nach der Bewertungsmatrix.
10. **PDF:** Klassenübersicht (Querformat), Bericht für ein Kind (z. B. für Elterngespräche) oder Berichte für alle Kinder in einer Datei.
11. **Mehrere Klassen und Zeiträume:** Beliebig viele Klassen auf einem Gerät. Pro Klasse beliebig viele Beobachtungszeiträume. Neue Beobachtungen gehören immer zum gewählten Zeitraum, der oben als Pille angezeigt wird. Liegt der heutige Tag außerhalb des gewählten Zeitraums, färbt sich die Pille gelb.

## Code-Schutz

Im Startmenü unter **Code-Schutz** legst du einen Zahlencode mit **4 bis 8 Ziffern** fest. Danach fragt die App beim Öffnen nach dem Code und sperrt sich wieder, wenn sie **5 Minuten im Hintergrund** war. Mit dem Schloss in der Kopfzeile sperrst du sofort. Nach 5 falschen Eingaben wartet die App, zuerst 30 Sekunden, bei weiteren Fehlversuchen länger.

**Bitte beachten:**

- Der Code ist eine **Sperre, keine Verschlüsselung.** Er hält andere ab, die dein entsperrtes Gerät in die Hand nehmen. Die gespeicherten Daten werden dadurch nicht verschlüsselt. **Sicherungsdateien kannst du mit einem Passwort verschlüsseln** (siehe unten), **PDFs sind nicht geschützt.** Bewahre PDFs an einem sicheren Ort auf. Android und iOS verschlüsseln den Gerätespeicher ohnehin, solange das Gerät eine Displaysperre hat.
- **Vergessener Code:** Dann lässt sich die App nur noch leeren (Code vergessen → „LÖSCHEN“ eintippen). Alle Daten auf dem Gerät sind danach weg. Mit einer Sicherung stellst du sie wieder her.
- **Widget (Android-App):** Das Widget zeigt die Kurznamen auch dann, wenn die App gesperrt ist. Wer den Startbildschirm sieht, sieht auch das Widget. Wenn das nicht passt, entferne das Widget.
- **Android-App:** Ist der Code-Schutz eingeschaltet, sind Screenshots und die Vorschau in der App-Übersicht gesperrt. Das betrifft auch deine eigenen Screenshots.

## Erinnerungen an offene Hausaufgaben

Die App arbeitet ohne Server. Deshalb kann sie dich **nicht zu einer festen Uhrzeit benachrichtigen, wenn sie geschlossen ist**. Das geht nur mit einem Server, der Mitteilungen verschickt, und der müsste Namen oder zumindest Daten übertragen. Stattdessen gibt es Möglichkeiten, die lokal bleiben:

- **Startmenü:** Offene Hausaufgaben stehen immer dort. Das funktioniert überall.
- **Widget (Android-App):** Der Startbildschirm zeigt, welche Kinder noch offene Hausaufgaben haben (siehe unten).
- **Kalender-Erinnerung (empfohlen):** Im Dialog *Erinnerungen* lädst du eine Kalenderdatei (.ics) mit einem Termin Montag bis Freitag zur gewählten Uhrzeit. Den Alarm schickt die Kalender-App deines Geräts, also zuverlässig und auch bei geschlossener App. Der Termin enthält keine Namen.
- **Zahl am App-Symbol (Web-App):** Die Anzahl offener Hausaufgaben erscheint am Symbol der installierten App. Auf iPad und iPhone (iOS 16.4 oder neuer) muss die App dafür auf dem Home-Bildschirm liegen und die Mitteilungen erlauben. Auf Android erscheint meist nur ein Punkt statt der Zahl.
- **Mitteilung am Schulmorgen (Web-App):** Nur mit Chrome auf Android oder am Computer bei installierter App. Der Browser weckt die App von Zeit zu Zeit selbst, und nur dann kann sie prüfen und eine Mitteilung mit der Anzahl (ohne Namen) zeigen. Verlass dich nicht allein darauf.

## Android-App mit Widget (APK)

Neben der Web-App gibt es eine richtige Android-App. Sie zeigt dieselbe Oberfläche und bietet zusätzlich das **Widget „Offene Hausaufgaben“**: Titel mit der Gesamtzahl, darunter jedes Kind mit offenen Hausaufgaben als **Vorname und Initial** (z. B. „Anna M.“), der Klasse, wie lange die älteste offen ist, und der Anzahl. Ein Tipp aufs Widget öffnet das Startmenü. Das Widget aktualisiert sich bei jeder Änderung in der App.

Die Android-Dateien liegen im Ordner `android/`. Eine APK kann nur mit dem Android-Werkzeug gebaut werden. Das übernimmt **GitHub für dich**:

1. Den gesamten Inhalt dieses Ordners (mit `android/` und `.github/`) ins Repository hochladen (siehe unten).
2. Im Repository: **Actions → „Android-APK bauen“ → Run workflow.** Nach etwa 5 bis 10 Minuten ist der Lauf fertig.
3. Im fertigen Lauf unten bei **Artifacts** die Datei **Lehrertasche-APK** herunterladen. Darin liegt `Lehrertasche-release.apk`.
4. Die APK aufs Android-Gerät übertragen und öffnen. Android fragt, ob diese Quelle Apps installieren darf. Das erlaubst du einmal. Die APK enthält nur Programmcode, nie Namen von Kindern.
5. Widget hinzufügen: Freie Stelle auf dem Startbildschirm lange drücken → *Widgets* → *Lehrertasche*. Oder in der App unter *Erinnerungen* → *Widget zum Startbildschirm hinzufügen*.

**Wichtig:**

- Die Android-App hat einen **eigenen Datenspeicher.** Daten aus der Web-App im Browser sind dort nicht automatisch da. Erstelle in der Web-App eine **Sicherung** (Startmenü → *Sichern und wiederherstellen*) und spiele sie in der Android-App ein. Danach den Browser-Speicher nicht mehr nutzen, sonst gibt es zwei Stände.
- Die App ruft **nie das Internet auf.** Jede Anfrage, die nicht aus den eigenen App-Dateien kommt, wird blockiert. Links öffnen im Browser.
- **Signatur:** Damit neue Versionen als Update über die alte installiert werden, liegt eine Schlüsseldatei im Repository (`android/signing/`). Weil sie öffentlich ist, könnte jemand eine APK mit derselben Signatur bauen. Deine Daten sind trotzdem geschützt, denn Android trennt Apps voneinander, und Updates kannst du nur selbst einspielen. Wenn du das nicht möchtest, lege eigene Schlüssel an und hinterlege sie in den Repository-Secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` und `KEY_PASSWORD`. Der Workflow verwendet sie dann automatisch. (Einmaliger Wechsel des Schlüssels erfordert eine Neuinstallation und damit Sicherung und Wiederherstellung.)
- **Version hochzählen:** `versionCode` in `android/app/build.gradle` erhöhen, wenn du ein Update über eine installierte Version legen willst.
- In Android Studio lässt sich der Ordner `android/` direkt öffnen und bauen.

## Auf GitHub veröffentlichen (GitHub Pages)

1. Auf github.com ein neues Repository anlegen (z. B. `lehrertasche`). Der Code enthält keine Daten von Kindern, das Repository darf deshalb öffentlich sein. Mit einem kostenlosen Konto funktioniert GitHub Pages nur bei öffentlichen Repositories.
2. Den **Inhalt** dieses Ordners hochladen, sodass `index.html` direkt im Hauptverzeichnis des Repositories liegt (über „Add file → Upload files“ oder mit `git`). Versteckte Ordner wie `.github` müssen mit hochgeladen werden, wenn du die Android-App bauen willst (am einfachsten mit `git`).
3. Im Repository: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“**, Branch `main`, Ordner `/ (root)`, speichern.
4. Nach ein bis zwei Minuten ist die App unter `https://DEIN-NAME.github.io/lehrertasche/` erreichbar.

### Als App installieren (Web-App)

- **iPad und iPhone (Safari):** Teilen-Symbol → „Zum Home-Bildschirm“.
- **Android (Chrome):** Menü → „App installieren“ oder „Zum Startbildschirm hinzufügen“. (Für das Widget brauchst du die APK.)
- **Laptop (Chrome oder Edge):** Installationssymbol in der Adressleiste.

Einmal geöffnet, steht die App auch ohne Internet zur Verfügung. Updates holt sie sich selbst, sobald eine Verbindung besteht.

## Datenschutz und Sicherung

- Namen, Beobachtungen und Abgabelisten liegen im Speicher dieses Geräts (IndexedDB). Es verlässt nichts das Gerät, außer Dateien, die du selbst exportierst. Benachrichtigungen und Kalenderdateien enthalten nur Zahlen, nie Namen.
- **Namen von Kindern sind personenbezogene Daten.** Kläre mit der Schulleitung oder dem Datenschutzbeauftragten, ob die Nutzung auf deinem Gerät erlaubt ist. Vornamen oder Kürzel genügen für die App.
- **Sichere regelmäßig** (Startmenü → „Sichern und wiederherstellen“). Löschst du die Browserdaten oder setzt das Gerät zurück, sind die Daten sonst weg. Das Startmenü erinnert dich nach zwei Wochen ohne Sicherung. Die Sicherung ist eine JSON-Datei, mit der du auch auf ein neues Gerät wechseln kannst. Sie enthält Klassen, Beobachtungen und Abgabelisten. Alte Sicherungen aus dem Kopfnoten-Beobachter lassen sich weiter einspielen.
- **Sicherungsdatei mit Passwort verschlüsseln** (beim Sichern vorgewählt): Die Datei heißt dann `Lehrertasche-Sicherung_<Datum>_verschluesselt.json` und enthält ohne das Passwort keine lesbaren Namen oder Zahlen. Das Passwort braucht mindestens 8 Zeichen, wird nirgends gespeichert und lässt sich **nicht zurücksetzen. Ohne Passwort ist die Sicherung für immer unlesbar.** Beim Wiederherstellen fragt die App danach, ein falsches Passwort oder eine veränderte Datei wird erkannt. Technik: Schlüssel aus dem Passwort per PBKDF2-SHA256 (600 000 Runden, zufälliges Salz), Verschlüsselung AES-256-GCM, alles mit der Verschlüsselung des Browsers (Web Crypto) auf dem Gerät. Die App entschlüsselt die fertige Datei zur Kontrolle sofort wieder, bevor sie gespeichert wird. Ohne Passwort gespeicherte Sicherungen (`Lehrertasche-Sicherung_<Datum>.json`) kann jeder lesen, der die Datei hat. Verschlüsselt wird nur die Sicherungsdatei, nicht die Daten im Gerät.
- **Lade Sicherungsdateien und PDFs nie ins GitHub-Repository hoch.** Die mitgelieferte `.gitignore` schützt vor versehentlichem Hochladen der Standard-Dateinamen.
- Safari kann Daten von Webseiten löschen, die lange nicht besucht wurden. Als Home-Bildschirm-App installierte Seiten sind davon ausgenommen. Installiere die App deshalb auf dem iPad und sichere trotzdem.

## Lokal ausprobieren

Im Ordner der App einen kleinen Webserver starten (Service Worker und Module brauchen `http://`, nicht `file://`):

```
python3 -m http.server 8000
```

Dann `http://localhost:8000` öffnen.

## Aufbau

```
index.html            Einstieg
manifest.webmanifest  Installation als App
sw.js                 Offline-Betrieb (Service Worker)
css/style.css         Gestaltung (hell und dunkel, Schrift Figtree)
js/app.js             Start und Adressen (Startmenü, Klassen, Hausaufgaben, Abgabelisten, Unterricht)
js/aspects.js         Die 13 Schwerpunkte mit Hinweisen zu + und − und der Hausaufgaben-Zähler
js/db.js              Lokaler Speicher (IndexedDB)
js/state.js           Zustand und alle Änderungen (inkl. Hausaufgaben offen/nachgeholt)
js/lzk.js             Abgabelisten für Lernzielkontrollen
js/lock.js            Code-Schutz (Prüfwert aus dem Code, Wartezeit nach Fehlversuchen)
js/backup-crypto.js   Passwort-Verschlüsselung der Sicherungsdatei (Web Crypto)
js/nav.js             Merkt sich, woher man in eine Klasse gekommen ist (Zurück-Pfeil)
js/reminders.js       Erinnerungen: Zahl am App-Symbol, Mitteilungen, Kalenderdatei, Daten fürs Widget
js/pdf.js             PDF-Erzeugung
js/views/             Startmenü, Klassenliste, Hausaufgaben, Abgabelisten, Unterricht, Kind-Detail, Auswertung, Verwalten, Export, Sicherung, Erinnerungen, Sperrbildschirm
vendor/               jsPDF (MIT)
fonts/                Figtree (App) und Liberation Sans (PDF), beide SIL OFL
licenses/             Lizenztexte der enthaltenen Bausteine
android/              Android-App (WebView-Hülle, Widget, Gradle), wird per GitHub Actions gebaut
.github/workflows/    Bauanleitung für die APK
```

### Anpassungen

- **Schwerpunkte und Hinweistexte** ändern: `js/aspects.js`.
- **Neue Datei zur App hinzufügen:** Pfad in der Liste `ASSETS` in `sw.js` ergänzen und `CACHE` hochzählen, damit sie auch offline verfügbar ist. Für die Android-App wird der Ordnerinhalt beim Bauen automatisch mitgenommen (siehe `syncWeb` in `android/app/build.gradle`).
- Die Hinweistexte zu + und − sind Kurzfassungen der Kriterien aus den Bewertungsmatrizen, keine Zitate.

## Hinweise zur Prüfung

**Web-App:** Getestet wurde in Chrome am Desktop sowie mit Tablet- und Handy-Emulation (Layout hell und dunkel, Bedienung, Startmenü, PDF-Export, Sicherung mit und ohne Passwort, Wiederherstellung, Tippflächen von mindestens 44 px, Farbkontraste ab 4,5 : 1, Schrift 150 %, Offline-Betrieb, Hausaufgaben mit Nachholen, Abgabelisten, Code-Sperre mit Fehlversuchen, Zeitsperre und „Code vergessen“, Datenbank-Update von älteren Ständen, Mitteilungen, Kalenderdatei). Die Zahl am App-Symbol und die Mitteilung am Schulmorgen konnten nur teilweise geprüft werden, weil dafür eine installierte App auf einem echten Gerät nötig ist. Auf iPhone und iPad öffnet sich beim Sichern und beim PDF der Teilen-Dialog („In Dateien sichern“).

**Android-App:** Die JavaScript-Seite der Brücke (Daten fürs Widget, Speichern, Bildschirmschutz) wurde mit einer nachgebildeten Brücke getestet. Die App-Hülle, das Widget und der Gradle-Bau wurden **nicht** auf einem Android-Gerät oder -Emulator ausgeführt, denn dafür war in der Entwicklungsumgebung weder das Android-Werkzeug noch ein Gerät verfügbar. Der Java-Code und die XML-Dateien wurden auf Syntax und auf fehlende Ressourcen geprüft. Wenn beim ersten Bauen ein Fehler erscheint, zeigt der Lauf unter *Actions* die Meldung. Probiere die App vor dem Einsatz im Unterricht einmal komplett aus: Start, Widget hinzufügen, Hausaufgabe eintragen, Widget prüfen, Sicherung speichern und wieder einspielen, Code-Sperre.

PDF-Schrift: Latein, Griechisch und Kyrillisch werden vollständig dargestellt (z. B. ş, ğ, ł, ć, č, ő). Namen in arabischer, chinesischer oder anderer Schrift erscheinen im PDF als Fragezeichen, in der App selbst werden sie korrekt angezeigt.
