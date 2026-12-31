package com.salih.murekkep;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MurekkepWidget")
public class MurekkepWidgetPlugin extends Plugin {
    @PluginMethod
    public void setLesson(PluginCall call) {
        JSArray words = call.getArray("words");
        WordWidgetProvider.save(
            getContext().getApplicationContext(),
            call.getString("title", ""),
            words != null ? words.toString() : "[]"
        );
        call.resolve();
    }

    /** Lets the launcher offer the widget; "requested" is false when it cannot. */
    @PluginMethod
    public void pin(PluginCall call) {
        boolean requested = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Context context = getContext().getApplicationContext();
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager != null && manager.isRequestPinAppWidgetSupported()) {
                requested = manager.requestPinAppWidget(
                    new ComponentName(context, WordWidgetProvider.class),
                    null,
                    null
                );
            }
        }
        JSObject ret = new JSObject();
        ret.put("requested", requested);
        call.resolve(ret);
    }
}
