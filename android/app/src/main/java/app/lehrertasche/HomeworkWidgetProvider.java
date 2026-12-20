package app.lehrertasche;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

/** Das Widget "Offene Hausaufgaben": Titel mit Gesamtzahl und darunter eine Liste der Kinder. */
public class HomeworkWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) update(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.list);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int appWidgetId, android.os.Bundle newOptions) {
        update(context, manager, appWidgetId);
    }

    /** Baut ein Widget neu auf. */
    static void update(Context ctx, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_homework);

        Intent service = new Intent(ctx, HomeworkWidgetService.class);
        service.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        service.setData(Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.list, service);
        views.setEmptyView(R.id.list, R.id.empty);

        int total = WidgetStore.total(ctx);
        views.setTextViewText(R.id.total, String.valueOf(total));
        views.setViewVisibility(R.id.total, total > 0 ? View.VISIBLE : View.GONE);

        // Ein Tipp auf Titel, leere Fläche oder eine Zeile öffnet die App am Startmenü.
        views.setOnClickPendingIntent(R.id.header, openApp(ctx, 1, false));
        views.setOnClickPendingIntent(R.id.empty, openApp(ctx, 1, false));
        views.setPendingIntentTemplate(R.id.list, openApp(ctx, 2, true));

        manager.updateAppWidget(appWidgetId, views);
    }

    /** Aktualisiert alle platzierten Widgets (nach neuen Daten aus der App). */
    static void refreshAll(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, HomeworkWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        for (int id : ids) update(ctx, manager, id);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.list);
    }

    /** Fragt das Startbildschirm-Programm, ob das Widget hinzugefügt werden darf (ab Android 8). */
    static boolean requestPin(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return false;
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        if (!manager.isRequestPinAppWidgetSupported()) return false;
        return manager.requestPinAppWidget(new ComponentName(ctx, HomeworkWidgetProvider.class), null, null);
    }

    private static PendingIntent openApp(Context ctx, int requestCode, boolean mutable) {
        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setAction(MainActivity.ACTION_OPEN_HOME);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Für Listeneinträge muss die Vorlage veränderbar sein. Der Intent ist ausdrücklich an unsere Activity gebunden.
            flags |= mutable ? PendingIntent.FLAG_MUTABLE : PendingIntent.FLAG_IMMUTABLE;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= mutable ? 0 : PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(ctx, requestCode, intent, flags);
    }
}
