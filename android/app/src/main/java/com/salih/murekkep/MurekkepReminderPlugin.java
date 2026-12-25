package com.salih.murekkep;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Calendar;

@CapacitorPlugin(name = "MurekkepReminder")
public class MurekkepReminderPlugin extends Plugin {
    private static final int ALARM_REQUEST_CODE = 4202;
    private static final int PERMISSION_REQUEST_CODE = 4203;

    private PendingIntent buildAlarmIntent(String title, String body) {
        Context context = getContext().getApplicationContext();
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.putExtra(ReminderReceiver.EXTRA_TITLE, title);
        intent.putExtra(ReminderReceiver.EXTRA_BODY, body);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT < 33) {
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }

        int current = ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.POST_NOTIFICATIONS
        );
        if (current == PackageManager.PERMISSION_GRANTED) {
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }

        if (getActivity() != null) {
            ActivityCompat.requestPermissions(
                getActivity(),
                new String[]{Manifest.permission.POST_NOTIFICATIONS},
                PERMISSION_REQUEST_CODE
            );
        }
        ret.put("granted", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void scheduleDaily(PluginCall call) {
        Integer rawHour = call.getInt("hour", 20);
        Integer rawMinute = call.getInt("minute", 0);
        int hour = rawHour != null ? Math.min(23, Math.max(0, rawHour)) : 20;
        int minute = rawMinute != null ? Math.min(59, Math.max(0, rawMinute)) : 0;
        String title = call.getString("title", "Mürekkep · Günlük Tekrar");
        String body = call.getString(
            "body",
            "Bugünkü kelime hedefine ulaşmak için kısa bir tekrar yap."
        );

        try {
            Context context = getContext().getApplicationContext();
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager == null) {
                JSObject err = new JSObject();
                err.put("scheduled", false);
                call.resolve(err);
                return;
            }

            PendingIntent pendingIntent = buildAlarmIntent(title, body);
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

            JSObject ret = new JSObject();
            ret.put("scheduled", true);
            call.resolve(ret);
        } catch (Exception ex) {
            JSObject ret = new JSObject();
            ret.put("scheduled", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        try {
            Context context = getContext().getApplicationContext();
            AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (alarmManager != null) {
                alarmManager.cancel(buildAlarmIntent("", ""));
            }
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            call.resolve(ret);
        } catch (Exception ex) {
            JSObject ret = new JSObject();
            ret.put("cancelled", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void sendTest(PluginCall call) {
        String title = call.getString("title", "Mürekkep · Test Bildirimi");
        String body = call.getString("body", "Günlük çalışma hatırlatıcın aktif!");
        ReminderReceiver.showNotification(getContext().getApplicationContext(), title, body);
        JSObject ret = new JSObject();
        ret.put("sent", true);
        call.resolve(ret);
    }
}
