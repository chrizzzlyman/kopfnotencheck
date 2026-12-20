package app.lehrertasche;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;
import java.util.regex.Pattern;

/**
 * Erinnerungen an Termine und Aufgaben. Die Web-App übergibt die nächsten Erinnerungen als Liste
 * {"v":1,"items":[{"id","at","title","body","route"}]}. Die Hülle speichert sie nur lokal, stellt einen einzigen
 * Systemalarm auf die früheste Zeit und zeigt zur Zeit eine Mitteilung. Es gibt keine Verbindung ins Internet.
 *
 * Schon gemeldete Erinnerungen werden mit Kennung und Zeit vermerkt, damit eine erneute Übergabe sie nicht noch
 * einmal meldet. Erinnerungen, die um mehr als drei Stunden verpasst wurden (Gerät war aus), entfallen.
 */
final class ReminderScheduler {
    static final String ACTION_ALARM = "app.lehrertasche.REMINDER_ALARM";
    static final String CHANNEL_ID = "termine";

    private static final String PREFS = "reminders";
    private static final String KEY_QUEUE = "queue";
    private static final String KEY_FIRED = "fired";
    private static final String KEY_ASKED = "asked";
    private static final long LATE_MS = 3L * 3600_000L;
    private static final long KEEP_FIRED_MS = 3L * 86_400_000L;
    private static final int MAX_ITEMS = 200;
    private static final int MAX_JSON_CHARS = 300_000;
    private static final Pattern ROUTE = Pattern.compile("^#/[A-Za-z0-9_\\-/]{0,80}$");

    private ReminderScheduler() {
    }

    static boolean isValidRoute(String route) {
        return route != null && ROUTE.matcher(route).matches();
    }

    private static String clip(String s, int max, String fallback) {
        if (s == null) return fallback;
        String t = s.trim();
        if (t.isEmpty()) return fallback;
        return t.length() > max ? t.substring(0, max) : t;
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String keyOf(JSONObject item) {
        return item.optString("id") + "@" + item.optLong("at");
    }

    /** Prüft die Liste der Web-App, speichert sie und stellt den Alarm. false = unbrauchbar. */
    static synchronized boolean save(Context ctx, String json) {
        if (json == null || json.length() > MAX_JSON_CHARS) return false;
        JSONArray clean = new JSONArray();
        try {
            JSONObject o = new JSONObject(json);
            JSONArray items = o.optJSONArray("items");
            if (o.optInt("v", 0) != 1 || items == null) return false;
            for (int i = 0; i < items.length() && clean.length() < MAX_ITEMS; i++) {
                JSONObject it = items.optJSONObject(i);
                if (it == null) continue;
                long at = it.optLong("at", 0);
                String id = clip(it.optString("id", ""), 80, "");
                if (at <= 0 || id.isEmpty()) continue;
                JSONObject c = new JSONObject();
                c.put("id", id);
                c.put("at", at);
                c.put("title", clip(it.optString("title", ""), 200, "Erinnerung"));
                c.put("body", clip(it.optString("body", ""), 300, ""));
                String route = it.optString("route", "");
                c.put("route", isValidRoute(route) ? route : "");
                clean.put(c);
            }
            prefs(ctx).edit().putString(KEY_QUEUE, clean.toString()).apply();
        } catch (JSONException e) {
            return false;
        }
        reschedule(ctx);
        return true;
    }

    /** Meldet, was fällig ist, und stellt den Alarm auf die nächste Erinnerung. */
    static synchronized void reschedule(Context ctx) {
        fireDue(ctx);
        scheduleNext(ctx);
    }

    private static JSONArray loadQueue(Context ctx) {
        try {
            return new JSONArray(prefs(ctx).getString(KEY_QUEUE, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static JSONObject loadFired(Context ctx) {
        try {
            return new JSONObject(prefs(ctx).getString(KEY_FIRED, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static void fireDue(Context ctx) {
        long now = System.currentTimeMillis();
        JSONArray queue = loadQueue(ctx);
        JSONObject fired = loadFired(ctx);
        JSONArray keep = new JSONArray();
        boolean changed = false;
        for (int i = 0; i < queue.length(); i++) {
            JSONObject item = queue.optJSONObject(i);
            if (item == null) continue;
            long at = item.optLong("at");
            String key = keyOf(item);
            if (fired.has(key)) {
                changed = true; // schon gemeldet: aus der Liste nehmen
            } else if (at <= now) {
                changed = true;
                try {
                    fired.put(key, now);
                } catch (JSONException ignored) {
                    // Schlüssel ist ein String: kann nicht fehlschlagen
                }
                if (now - at <= LATE_MS) post(ctx, key, item.optString("title"), item.optString("body"), item.optString("route"));
            } else {
                keep.put(item);
            }
        }
        // alte Vermerke löschen
        Iterator<String> it = fired.keys();
        while (it.hasNext()) {
            String k = it.next();
            if (now - fired.optLong(k, 0) > KEEP_FIRED_MS) {
                it.remove();
                changed = true;
            }
        }
        if (changed) prefs(ctx).edit().putString(KEY_QUEUE, keep.toString()).putString(KEY_FIRED, fired.toString()).apply();
    }

    private static PendingIntent alarmIntent(Context ctx) {
        Intent i = new Intent(ctx, ReminderReceiver.class).setAction(ACTION_ALARM);
        return PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void scheduleNext(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = alarmIntent(ctx);
        JSONArray queue = loadQueue(ctx);
        long next = Long.MAX_VALUE;
        for (int i = 0; i < queue.length(); i++) {
            JSONObject item = queue.optJSONObject(i);
            if (item != null) next = Math.min(next, item.optLong("at", Long.MAX_VALUE));
        }
        if (next == Long.MAX_VALUE) {
            am.cancel(pi);
            return;
        }
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pi); // Recht für genaue Alarme fehlt: ungefähre Zeit
        }
    }

    /** true, wenn Android den Alarm minutengenau auslösen darf. */
    static boolean exactAllowed(Context ctx) {
        if (Build.VERSION.SDK_INT < 31) return true;
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    // ---------------------------------------------------------------- Mitteilungen

    private static void ensureChannel(NotificationManager nm) {
        if (Build.VERSION.SDK_INT < 26 || nm == null) return;
        if (nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Termine und Aufgaben", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Erinnerungen an Termine und Aufgaben aus der Lehrertasche");
        ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(ch);
    }

    static void createChannel(Context ctx) {
        ensureChannel((NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE));
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder builder(Context ctx) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CHANNEL_ID) : new Notification.Builder(ctx).setPriority(Notification.PRIORITY_HIGH);
    }

    static void post(Context ctx, String key, String title, String body, String route) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        ensureChannel(nm);
        Intent open = new Intent(ctx, MainActivity.class)
                .setAction(MainActivity.ACTION_OPEN_ROUTE)
                .putExtra(MainActivity.EXTRA_ROUTE, isValidRoute(route) ? route : "#/")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int id = key.hashCode() & 0x7fffffff;
        PendingIntent pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // Auf dem gesperrten Bildschirm steht nur ein neutraler Text, der Titel erst nach dem Entsperren.
        Notification pub = builder(ctx).setSmallIcon(R.drawable.ic_stat_bell).setContentTitle("Erinnerung").setContentText("Lehrertasche").build();
        Notification n = builder(ctx)
                .setSmallIcon(R.drawable.ic_stat_bell)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPublicVersion(pub)
                .build();
        try {
            nm.notify(id, n);
        } catch (SecurityException ignored) {
            // Erlaubnis für Mitteilungen fehlt
        }
    }

    static void postTest(Context ctx) {
        post(ctx, "test@" + System.currentTimeMillis(), "Testmitteilung", "So melden sich Termine und Aufgaben.", "#/kalender");
    }

    // ---------------------------------------------------------------- Erlaubnis

    /** "granted", "denied" oder "default" (noch nicht gefragt). */
    static String permissionState(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.areNotificationsEnabled()) return "granted";
        if (Build.VERSION.SDK_INT < 33 || prefs(ctx).getBoolean(KEY_ASKED, false)) return "denied";
        return "default";
    }

    static void markAsked(Context ctx) {
        prefs(ctx).edit().putBoolean(KEY_ASKED, true).apply();
    }

    static String permissionName() {
        return Manifest.permission.POST_NOTIFICATIONS;
    }
}
