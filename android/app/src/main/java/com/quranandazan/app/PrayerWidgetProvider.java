package com.quranandazan.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Home-screen widget: shows the NEXT prayer with a live, self-ticking countdown.
 *
 * It reads the prayer schedule that the JS layer already persists for the
 * status-bar notification — AzanPlugin.setPrayerSchedule() writes it into
 * PrayerNotifService's "StepPrefs" under K_SCHEDULE as a sorted JSON array of
 * {label, timeStr, atMs}. The countdown is a native RemoteViews Chronometer in
 * count-down mode, so it ticks second-by-second with no app process running.
 * refreshAll() is called whenever the schedule changes; the OS also re-runs
 * onUpdate() every updatePeriodMillis so the "next prayer" advances on its own.
 */
public class PrayerWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildViews(context));
        }
    }

    /** Called right after the JS layer pushes a fresh prayer schedule. */
    static void refreshAll(Context context) {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            ComponentName provider = new ComponentName(context, PrayerWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(provider);
            if (ids == null || ids.length == 0) return;
            RemoteViews views = buildViews(context);
            for (int id : ids) mgr.updateAppWidget(id, views);
        } catch (Exception ignored) {}
    }

    private static RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer);

        String label = "—";
        String timeStr = "";
        long atMs = 0L;
        long now = System.currentTimeMillis();

        try {
            SharedPreferences p = context.getSharedPreferences(PrayerNotifService.PREFS, Context.MODE_PRIVATE);
            String json;
            synchronized (PrayerNotifService.PREFS_LOCK) { json = p.getString(PrayerNotifService.K_SCHEDULE, ""); }
            if (json != null && !json.isEmpty()) {
                JSONArray arr = new JSONArray(json);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.getJSONObject(i);
                    long at = o.optLong("atMs", 0);
                    if (at <= now) continue;
                    label = o.optString("label", "");
                    timeStr = o.optString("timeStr", "");
                    atMs = at;
                    break;
                }
            }
        } catch (Exception ignored) {}

        views.setTextViewText(R.id.pw_name, label);
        views.setTextViewText(R.id.pw_time, timeStr.isEmpty() ? "Set your location" : timeStr);

        if (atMs > now) {
            // Chronometer.base uses the elapsedRealtime timebase, not wall-clock.
            long base = SystemClock.elapsedRealtime() + (atMs - now);
            views.setChronometerCountDown(R.id.pw_countdown, true);
            views.setChronometer(R.id.pw_countdown, base, null, true);
        } else {
            // No upcoming prayer known — stop the ticker at zero.
            views.setChronometer(R.id.pw_countdown, SystemClock.elapsedRealtime(), null, false);
            views.setTextViewText(R.id.pw_countdown, "--:--");
        }

        Intent openApp = new Intent(context, MainActivity.class);
        openApp.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            context, 1, openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.pw_root, pi);

        return views;
    }
}
