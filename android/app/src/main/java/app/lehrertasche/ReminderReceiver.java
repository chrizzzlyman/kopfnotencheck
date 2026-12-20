package app.lehrertasche;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Wird vom Systemalarm geweckt und nach Neustart, App-Update sowie Änderung von Uhrzeit oder Zeitzone:
 * meldet, was fällig ist, und stellt den Alarm auf die nächste Erinnerung.
 */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final Context app = context.getApplicationContext();
        final PendingResult result = goAsync();
        new Thread(() -> {
            try {
                ReminderScheduler.reschedule(app);
            } finally {
                result.finish();
            }
        }).start();
    }
}
