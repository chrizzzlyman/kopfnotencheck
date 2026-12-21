package app.lehrertasche;

import android.content.Context;
import android.util.Base64;
import android.webkit.JavascriptInterface;

/**
 * Brücke zwischen der Web-App (window.KopfnotenAndroid) und Android.
 * Die Methoden laufen nicht im Hauptthread. Alles, was Oberfläche betrifft, geht über die Activity.
 */
final class AndroidBridge {
    private final MainActivity activity;
    private final Context app;

    AndroidBridge(MainActivity activity) {
        this.activity = activity;
        this.app = activity.getApplicationContext();
    }

    /** Offene Hausaufgaben für das Widget: {"v":1,"total":n,"kids":[{"n":"Anna M.","c":"7b","k":2,"o":ms}]} */
    @JavascriptInterface
    public void setOpenHomework(String json) {
        if (WidgetStore.save(app, json)) HomeworkWidgetProvider.refreshAll(app);
    }

    /** Speichert eine Datei über den Systemdialog "Speichern unter". Das Ergebnis meldet window.__kopfSaveDone(id, status). */
    @JavascriptInterface
    public void saveFile(String id, String name, String mime, String base64) {
        byte[] bytes;
        try {
            bytes = Base64.decode(base64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            activity.runOnUiThread(() -> activity.notifySave(id, "error"));
            return;
        }
        activity.requestSave(id, name, mime, bytes);
    }

    /** Bittet das Startbildschirm-Programm, das Widget hinzuzufügen. false = nicht möglich, der Nutzer muss es selbst hinzufügen. */
    @JavascriptInterface
    public boolean pinWidget() {
        try {
            return HomeworkWidgetProvider.requestPin(app);
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Termine und Aufgaben: {"v":1,"items":[{"id","at","title","body","route"}]}. Stellt den Systemalarm auf die früheste Zeit. */
    @JavascriptInterface
    public boolean setReminders(String json) {
        return ReminderScheduler.save(app, json);
    }

    /** "granted", "denied" oder "default" (noch nicht gefragt). */
    @JavascriptInterface
    public String notificationPermission() {
        return ReminderScheduler.permissionState(app);
    }

    /** Fragt nach der Erlaubnis für Mitteilungen. Das Ergebnis meldet window.__kopfNotifPerm("granted" oder "denied"). */
    @JavascriptInterface
    public void requestNotificationPermission() {
        activity.runOnUiThread(activity::requestNotificationPermission);
    }

    /** Darf Android den Alarm minutengenau auslösen? */
    @JavascriptInterface
    public boolean exactAlarmsAllowed() {
        return ReminderScheduler.exactAllowed(app);
    }

    /** Zeigt sofort eine Testmitteilung. */
    @JavascriptInterface
    public void showTestNotification() {
        ReminderScheduler.postTest(app);
    }

    /** Zusätzlicher Bildschirmschutz, solange Noten sichtbar sind. Ändert nicht, ob der Code-Schutz ihn dauerhaft verlangt. */
    @JavascriptInterface
    public void setTemporarySecure(boolean on) {
        activity.runOnUiThread(() -> activity.applySecure(on || WidgetStore.isSecure(app)));
    }

    /** Schaltet den Bildschirmschutz ein oder aus (keine Screenshots, keine Vorschau in der App-Übersicht). */
    @JavascriptInterface
    public void setSecure(boolean on) {
        WidgetStore.setSecure(app, on);
        activity.runOnUiThread(() -> activity.applySecure(on));
    }

    /** Hält den Bildschirm an, solange die App offen ist (kein Abdunkeln, keine Gerätesperre). Die Web-Seite gibt ihn nach einer Weile ohne Berührung wieder frei. */
    @JavascriptInterface
    public void setKeepScreenOn(boolean on) {
        activity.runOnUiThread(() -> activity.applyKeepScreenOn(on));
    }
}
