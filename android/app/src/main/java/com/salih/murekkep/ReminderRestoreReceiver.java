package com.salih.murekkep;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Sets the daily reminder again after a restart, an app update or a clock change. */
public class ReminderRestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent != null ? intent.getAction() : null;
        if (
            Intent.ACTION_BOOT_COMPLETED.equals(action) ||
            Intent.ACTION_MY_PACKAGE_REPLACED.equals(action) ||
            Intent.ACTION_TIME_CHANGED.equals(action) ||
            Intent.ACTION_TIMEZONE_CHANGED.equals(action)
        ) {
            ReminderScheduler.restore(context.getApplicationContext());
        }
    }
}
