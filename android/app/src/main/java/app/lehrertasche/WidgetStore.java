package app.lehrertasche;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;

/**
 * Speichert, was das Widget anzeigt, und kleine Einstellungen der Hülle.
 * Die Web-App schickt nur Kurznamen ("Anna M."), Klasse, Anzahl und Zeitpunkt, nie ganze Nachnamen.
 */
final class WidgetStore {

    /** Eine Zeile im Widget: ein Kind mit offenen Hausaufgaben. */
    static final class Row {
        final String name;
        final String cls;
        final int count;
        final long oldest;

        Row(String name, String cls, int count, long oldest) {
            this.name = name;
            this.cls = cls;
            this.count = count;
            this.oldest = oldest;
        }
    }

    private static final String PREFS_WIDGET = "widget";
    private static final String KEY_DATA = "data";
    private static final String PREFS_APP = "app";
    private static final String KEY_SECURE = "secure";
    private static final int MAX_JSON_CHARS = 200_000;
    private static final int MAX_ROWS = 100;

    private WidgetStore() {
    }

    /** Prüft die Daten der Web-App und speichert sie. Gibt false zurück, wenn sie unbrauchbar sind. */
    static boolean save(Context ctx, String json) {
        if (json == null || json.length() > MAX_JSON_CHARS) return false;
        try {
            JSONObject o = new JSONObject(json);
            if (o.optInt("v", 0) != 1 || o.optJSONArray("kids") == null) return false;
            ctx.getSharedPreferences(PREFS_WIDGET, Context.MODE_PRIVATE).edit().putString(KEY_DATA, o.toString()).apply();
            return true;
        } catch (JSONException e) {
            return false;
        }
    }

    private static JSONObject load(Context ctx) {
        String s = ctx.getSharedPreferences(PREFS_WIDGET, Context.MODE_PRIVATE).getString(KEY_DATA, null);
        if (s == null) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    static List<Row> rows(Context ctx) {
        List<Row> out = new ArrayList<>();
        JSONObject o = load(ctx);
        if (o == null) return out;
        JSONArray kids = o.optJSONArray("kids");
        if (kids == null) return out;
        for (int i = 0; i < kids.length() && out.size() < MAX_ROWS; i++) {
            JSONObject k = kids.optJSONObject(i);
            if (k == null) continue;
            String name = clip(k.optString("n", ""), 60);
            if (name.isEmpty()) continue;
            out.add(new Row(name, clip(k.optString("c", ""), 60), Math.max(0, k.optInt("k", 0)), k.optLong("o", 0L)));
        }
        return out;
    }

    /** Gesamtzahl offener Hausaufgaben (alle Kinder). */
    static int total(Context ctx) {
        JSONObject o = load(ctx);
        if (o == null) return 0;
        int total = o.optInt("total", -1);
        if (total >= 0) return total;
        int sum = 0;
        for (Row r : rows(ctx)) sum += r.count;
        return sum;
    }

    private static String clip(String s, int max) {
        s = s.trim();
        return s.length() > max ? s.substring(0, max) : s;
    }

    /** Kalendertage zwischen zwei Zeitpunkten (Ortszeit), 0 = heute. */
    static int dayDiff(long ts, long now) {
        return (int) Math.round((startOfDay(now) - startOfDay(ts)) / 86400000.0);
    }

    private static long startOfDay(long t) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(t);
        c.set(Calendar.HOUR_OF_DAY, 0);
        c.set(Calendar.MINUTE, 0);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    // ---- Bildschirmschutz (Code-Sperre ist eingeschaltet): kein Screenshot, keine Vorschau in der Aufgabenübersicht

    static boolean isSecure(Context ctx) {
        return ctx.getSharedPreferences(PREFS_APP, Context.MODE_PRIVATE).getBoolean(KEY_SECURE, false);
    }

    static void setSecure(Context ctx, boolean on) {
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS_APP, Context.MODE_PRIVATE).edit();
        e.putBoolean(KEY_SECURE, on).apply();
    }
}
