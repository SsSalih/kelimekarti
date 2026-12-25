package com.salih.murekkep;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MurekkepTtsPlugin.class);
        registerPlugin(MurekkepReminderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
