package com.salih.murekkep;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

/** Home screen widget with the words of the next lesson and their Turkish meanings. */
public class WordWidgetProvider extends AppWidgetProvider {
    static final String PREFS = "murekkep_widget";
    static final String KEY_TITLE = "title";
    static final String KEY_WORDS = "words";

    static void save(Context context, String title, String wordsJson) {
        SharedPreferences saved = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (
            title.equals(saved.getString(KEY_TITLE, null)) &&
            wordsJson.equals(saved.getString(KEY_WORDS, null))
        ) {
            return;
        }
        saved.edit().putString(KEY_TITLE, title).putString(KEY_WORDS, wordsJson).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) {
            return;
        }
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, WordWidgetProvider.class)));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        update(context, manager, widgetIds);
    }

    private static void update(Context context, AppWidgetManager manager, int[] widgetIds) {
        String title = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TITLE, "");
        for (int id : widgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.word_widget);
            views.setTextViewText(
                R.id.word_widget_title,
                title.isEmpty() ? context.getString(R.string.word_widget_name) : title
            );

            Intent list = new Intent(context, WordWidgetService.class);
            list.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
            // Extras do not count when intents are compared, the address does
            list.setData(Uri.parse(list.toUri(Intent.URI_INTENT_SCHEME)));
            views.setRemoteAdapter(R.id.word_widget_list, list);
            views.setEmptyView(R.id.word_widget_list, R.id.word_widget_empty);

            views.setOnClickPendingIntent(R.id.word_widget_root, openApp(context, false));
            views.setPendingIntentTemplate(R.id.word_widget_list, openApp(context, true));
            manager.updateAppWidget(id, views);
        }
        manager.notifyAppWidgetViewDataChanged(widgetIds, R.id.word_widget_list);
    }

    /** Rows fill in the intent of the list, which only works while it can be changed. */
    private static PendingIntent openApp(Context context, boolean forRows) {
        Intent launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (!forRows) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            flags |= PendingIntent.FLAG_MUTABLE;
        }
        return PendingIntent.getActivity(context, forRows ? 4221 : 4220, launch, flags);
    }
}
