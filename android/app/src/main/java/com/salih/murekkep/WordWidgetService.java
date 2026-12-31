package com.salih.murekkep;

import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Fills the rows of the word widget from what the app saved last. */
public class WordWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new WordRows(getApplicationContext());
    }

    private static final class WordRows implements RemoteViewsFactory {
        private final Context context;
        private JSONArray words = new JSONArray();

        WordRows(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            String saved = context
                .getSharedPreferences(WordWidgetProvider.PREFS, Context.MODE_PRIVATE)
                .getString(WordWidgetProvider.KEY_WORDS, "[]");
            try {
                words = new JSONArray(saved);
            } catch (JSONException ex) {
                words = new JSONArray();
            }
        }

        @Override
        public void onDestroy() {}

        @Override
        public int getCount() {
            return words.length();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.word_widget_row);
            JSONObject word = words.optJSONObject(position);
            row.setTextViewText(R.id.word_widget_english, word != null ? word.optString("en") : "");
            row.setTextViewText(R.id.word_widget_turkish, word != null ? word.optString("tr") : "");
            row.setOnClickFillInIntent(R.id.word_widget_row, new Intent());
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
