package com.quranandazan.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {


    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(AzanPlugin.class);
        registerPlugin(MushafPdfPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { sendToJS("hardwareBack", "{}"); }
        });
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0xFF026A37));
        if (Build.VERSION.SDK_INT >= 35) {
            // The platform enforces edge-to-edge for our target SDK. Set icon
            // contrast without writing deprecated window colors or cutout modes.
            android.view.WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(0,
                    android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                    android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
            }
        } else {
            androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            if (Build.VERSION.SDK_INT >= 28) {
                // Draw into a landscape notch too (35+ does this by default); the
                // web layer pads by the cutout via the safe-area vars.
                getWindow().getAttributes().layoutInDisplayCutoutMode =
                    android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            }
            androidx.core.view.WindowInsetsControllerCompat bars =
                androidx.core.view.WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
            bars.setAppearanceLightStatusBars(false);
            bars.setAppearanceLightNavigationBars(false);
        }
        // Handle alarm ring intent (from AlarmReceiver when app was in background)
        handleAlarmIntent(getIntent());

    }


    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAlarmIntent(intent);
    }


    private void handleAlarmIntent(Intent intent) {
        if (intent == null) return;
        // Adhkar reminder was dismissed → open the adhkar screen.
        final String openAdhkar = intent.getStringExtra("openAdhkar");
        if (openAdhkar != null) {
            new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(
                () -> sendToJS("openAdhkar", "{\"when\":\"" + openAdhkar + "\"}"), 900);
        }
        if (intent.getBooleanExtra("alarmRing", false)) {
            int alarmId = intent.getIntExtra("alarmId", -1);
            if (alarmId >= 0) {
                // Slight delay to ensure JS bridge is ready
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                    sendToJS("alarmRing", "{\"alarmId\":" + alarmId + "}");
                    // Dismiss the alarm notification
                    AlarmReceiver.cancelNotification(this, alarmId);
                }, 800);
            }
        }
    }

    /** Fire a JS custom event on window */
    private void sendToJS(String eventName, String payload) {
        try {
            getBridge().triggerJSEvent(eventName, "window", payload);
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
