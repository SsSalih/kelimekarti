package com.salih.murekkep;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONObject;

public class ReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "murekkep_daily_reminder";
    private static final int NOTIFICATION_ID = 4201;

    @Override
    public void onReceive(Context context, Intent intent) {
        // The alarm that just rang is set again for tomorrow
        ReminderScheduler.restore(context.getApplicationContext());
        if (!ReminderScheduler.shouldRemindNow(context)) {
            return;
        }
        JSONObject message = ReminderScheduler.takeNextMessage(context);
        String title = message != null ? message.optString("title") : "";
        String body = message != null ? message.optString("body") : "";
        showNotification(
            context,
            title.isEmpty() ? "Mürekkep · Günlük Tekrar" : title,
            body.isEmpty() ? "Bugünkü kelime hedefine ulaşmak için kısa bir tekrar yap." : body
        );
    }

    public static void showNotification(Context context, String title, String body) {
        try {
            NotificationManager manager =
                (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) {
                return;
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Günlük Hatırlatıcı",
                    NotificationManager.IMPORTANCE_DEFAULT
                );
                channel.setDescription("Günlük kelime tekrar hatırlatmaları");
                manager.createNotificationChannel(channel);
            }

            Intent launchIntent = new Intent(context, MainActivity.class);
            launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent contentIntent = PendingIntent.getActivity(
                context,
                NOTIFICATION_ID,
                launchIntent,
                pendingFlags
            );

            Notification.Builder builder =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(context, CHANNEL_ID)
                    : new Notification.Builder(context);

            int iconRes = context.getApplicationInfo().icon;
            builder
                .setSmallIcon(iconRes != 0 ? iconRes : android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(contentIntent);

            manager.notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException ignored) {
            // Notification permission denied on Android 13+
        } catch (Exception ignored) {
            // Avoid crashing background receiver
        }
    }
}
