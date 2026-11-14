package com.quranandazan.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Notification Stop only stops playback; it never launches an activity. */
public class AlarmStopReceiver extends BroadcastReceiver {
    static final String ACTION_STOP = "com.quranandazan.app.STOP_ALARM";

    @Override public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_STOP.equals(intent.getAction())) return;
        context.stopService(new Intent(context, AlarmRingService.class));
    }
}
