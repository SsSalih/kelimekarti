package com.salih.murekkep;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.util.Calendar;

/** Sets the daily alarm and remembers it, because Android forgets alarms when the phone restarts. */
final class ReminderScheduler {
    private static final int ALARM_REQUEST_CODE = 4202;
    private static final String PREFS = "murekkep_reminder";
    private static final String KEY_HOUR = "hour";
    private static final String KEY_MINUTE = "minute";
    private static final String KEY_TITLE = "title";
    private static final String KEY_BODY = "body";

    private ReminderScheduler() {}

    static boolean schedule(Context context, int hour, int minute, String title, String body) {
        if (!setAlarm(context, hour, minute, title, body)) {
            return false;
        }
        prefs(context)
            .edit()
            .putInt(KEY_HOUR, hour)
            .putInt(KEY_MINUTE, minute)
            .putString(KEY_TITLE, title)
            .putString(KEY_BODY, body)
            .apply();
        return true;
    }

    static void cancel(Context context) {
        prefs(context).edit().clear().apply();
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager != null) {
            alarmManager.cancel(buildAlarmIntent(context, "", ""));
        }
    }

    /** Sets the saved alarm again; does nothing when the reminder is off. */
    static void restore(Context context) {
        SharedPreferences saved = prefs(context);
        if (!saved.contains(KEY_HOUR)) {
            return;
        }
        setAlarm(
            context,
            saved.getInt(KEY_HOUR, 20),
            saved.getInt(KEY_MINUTE, 0),
            saved.getString(KEY_TITLE, ""),
            saved.getString(KEY_BODY, "")
        );
    }

    private static boolean setAlarm(Context context, int hour, int minute, String title, String body) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return false;
        }

        PendingIntent pendingIntent = buildAlarmIntent(context, title, body);
        alarmManager.cancel(pendingIntent);

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis()) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        alarmManager.setInexactRepeating(
            AlarmManager.RTC_WAKEUP,
            cal.getTimeInMillis(),
            AlarmManager.INTERVAL_DAY,
            pendingIntent
        );
        return true;
    }

    private static PendingIntent buildAlarmIntent(Context context, String title, String body) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.putExtra(ReminderReceiver.EXTRA_TITLE, title);
        intent.putExtra(ReminderReceiver.EXTRA_BODY, body);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
