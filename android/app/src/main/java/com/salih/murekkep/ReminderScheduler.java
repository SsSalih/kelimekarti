package com.salih.murekkep;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sets one alarm for every reminder time of the day and remembers them, because Android forgets
 * alarms when the phone restarts. An alarm rings once and is set again for the next day.
 */
final class ReminderScheduler {
    /** The single daily alarm of older versions. */
    private static final int OLD_ALARM_REQUEST_CODE = 4202;
    private static final int FIRST_SLOT_REQUEST_CODE = 4210;
    private static final int MAX_SLOTS = 6;
    private static final String PREFS = "murekkep_reminder";
    private static final String KEY_TIMES = "times";
    private static final String KEY_MESSAGES = "messages";
    private static final String KEY_DONE_DATE = "done_date";
    private static final String KEY_NEXT_MESSAGE = "next_message";
    private static final String KEY_OLD_HOUR = "hour";
    private static final String KEY_OLD_MINUTE = "minute";

    private ReminderScheduler() {}

    static boolean schedule(Context context, JSONArray times, JSONArray messages, String doneDate) {
        prefs(context)
            .edit()
            .remove(KEY_OLD_HOUR)
            .remove(KEY_OLD_MINUTE)
            .putString(KEY_TIMES, times.toString())
            .putString(KEY_MESSAGES, messages.toString())
            .putString(KEY_DONE_DATE, doneDate)
            .apply();
        return setAlarms(context, times);
    }

    static void cancel(Context context) {
        prefs(context).edit().clear().apply();
        cancelAlarms(context);
    }

    /** Sets the saved alarms again; does nothing when the reminder is off. */
    static void restore(Context context) {
        SharedPreferences saved = prefs(context);
        if (saved.contains(KEY_TIMES)) {
            setAlarms(context, parse(saved.getString(KEY_TIMES, "[]")));
        } else if (saved.contains(KEY_OLD_HOUR)) {
            // Saved by an older version; the app replaces it when it is opened
            JSONArray times = new JSONArray();
            times.put(
                String.format(
                    Locale.US,
                    "%02d:%02d",
                    saved.getInt(KEY_OLD_HOUR, 20),
                    saved.getInt(KEY_OLD_MINUTE, 0)
                )
            );
            schedule(context, times, new JSONArray(), "");
        }
    }

    /** Whether the reminders are on and today's goal is still open. */
    static boolean shouldRemindNow(Context context) {
        SharedPreferences saved = prefs(context);
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        return saved.contains(KEY_TIMES) && !today.equals(saved.getString(KEY_DONE_DATE, ""));
    }

    /** The messages take turns; null when the app has not saved any yet. */
    static JSONObject takeNextMessage(Context context) {
        SharedPreferences saved = prefs(context);
        JSONArray messages = parse(saved.getString(KEY_MESSAGES, "[]"));
        if (messages.length() == 0) {
            return null;
        }
        int index = saved.getInt(KEY_NEXT_MESSAGE, 0) % messages.length();
        saved.edit().putInt(KEY_NEXT_MESSAGE, index + 1).apply();
        return messages.optJSONObject(index);
    }

    private static boolean setAlarms(Context context, JSONArray times) {
        cancelAlarms(context);
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return false;
        }
        int count = Math.min(MAX_SLOTS, times.length());
        for (int slot = 0; slot < count; slot++) {
            long at = nextTime(times.optString(slot));
            if (at > 0) {
                alarmManager.setAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    at,
                    buildAlarmIntent(context, FIRST_SLOT_REQUEST_CODE + slot)
                );
            }
        }
        return count > 0;
    }

    private static void cancelAlarms(Context context) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        alarmManager.cancel(buildAlarmIntent(context, OLD_ALARM_REQUEST_CODE));
        for (int slot = 0; slot < MAX_SLOTS; slot++) {
            alarmManager.cancel(buildAlarmIntent(context, FIRST_SLOT_REQUEST_CODE + slot));
        }
    }

    /** The next moment with this "HH:mm" on the clock, or 0 when the text is not a time. */
    private static long nextTime(String time) {
        String[] parts = time.split(":");
        if (parts.length != 2) {
            return 0;
        }
        try {
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, Integer.parseInt(parts[0]));
            cal.set(Calendar.MINUTE, Integer.parseInt(parts[1]));
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            if (cal.getTimeInMillis() <= System.currentTimeMillis()) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
            }
            return cal.getTimeInMillis();
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    private static JSONArray parse(String json) {
        try {
            return new JSONArray(json);
        } catch (JSONException ex) {
            return new JSONArray();
        }
    }

    private static PendingIntent buildAlarmIntent(Context context, int requestCode) {
        Intent intent = new Intent(context, ReminderReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
