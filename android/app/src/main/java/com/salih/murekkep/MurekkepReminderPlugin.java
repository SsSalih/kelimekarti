package com.salih.murekkep;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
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
    public void schedule(PluginCall call) {
        JSArray times = call.getArray("times");
        JSArray messages = call.getArray("messages");
        JSObject ret = new JSObject();
        try {
            ret.put(
                "scheduled",
                times != null &&
                    ReminderScheduler.schedule(
                        getContext().getApplicationContext(),
                        times,
                        messages != null ? messages : new JSArray(),
                        call.getString("doneDate", "")
                    )
            );
        } catch (Exception ex) {
            ret.put("scheduled", false);
        }
        call.resolve(ret);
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
