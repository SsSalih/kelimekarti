package com.salih.murekkep;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MurekkepTtsPlugin.class);
        registerPlugin(MurekkepReminderPlugin.class);
        registerPlugin(MurekkepWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                goBackInApp();
            }
        });
    }

    /** The page closes its topmost screen itself; the app only leaves when it has none left. */
    private void goBackInApp() {
        if (getBridge() == null || getBridge().getWebView() == null) {
            moveTaskToBack(true);
            return;
        }
        getBridge().getWebView().evaluateJavascript(
            "window.murekkepBack ? window.murekkepBack() : false",
            (handled) -> {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        );
    }
}
