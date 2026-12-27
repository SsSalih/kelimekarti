package com.salih.murekkep;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MurekkepReminder")
public class MurekkepReminderPlugin extends Plugin {
    private static final int PERMISSION_REQUEST_CODE = 4203;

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
            JSObject ret = new JSObject();
            ret.put("scheduled", ReminderScheduler.schedule(context, hour, minute, title, body));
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
            ReminderScheduler.cancel(getContext().getApplicationContext());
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
