package app.lehrertasche;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.List;

/** Liefert die Zeilen der Widget-Liste. */
public class HomeworkWidgetService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext());
    }

    private static final class Factory implements RemoteViewsFactory {
        private final Context ctx;
        private List<WidgetStore.Row> rows = new ArrayList<>();

        Factory(Context ctx) {
            this.ctx = ctx;
        }

        @Override
        public void onCreate() {
            rows = WidgetStore.rows(ctx);
        }

        @Override
        public void onDataSetChanged() {
            rows = WidgetStore.rows(ctx);
        }

        @Override
        public void onDestroy() {
            rows.clear();
        }

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= rows.size()) return null;
            WidgetStore.Row r = rows.get(position);
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_row);
            v.setTextViewText(R.id.row_name, r.name);
            v.setTextViewText(R.id.row_meta, meta(r));
            v.setTextViewText(R.id.row_count, String.valueOf(r.count));
            v.setOnClickFillInIntent(R.id.row, new Intent());
            return v;
        }

        /** "7b Deutsch · ältestes vor 9 Tagen" */
        private String meta(WidgetStore.Row r) {
            int days = r.oldest > 0 ? WidgetStore.dayDiff(r.oldest, System.currentTimeMillis()) : 0;
            String age;
            if (days <= 0) age = ctx.getString(R.string.oldest_today);
            else if (days == 1) age = ctx.getString(R.string.oldest_yesterday);
            else age = ctx.getString(R.string.oldest_days, days);
            return r.cls.isEmpty() ? age : r.cls + " \u00b7 " + age;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
