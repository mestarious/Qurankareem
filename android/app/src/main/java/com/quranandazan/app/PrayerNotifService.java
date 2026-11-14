package com.quranandazan.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * PrayerNotifService — hosts the always-visible "Next Prayer" status-bar
 * notification. JS writes a sorted 7-day schedule via AzanPlugin.setPrayerSchedule;
 * this service reads it and refreshes the countdown once a minute, even while the
 * app is closed. Declared foregroundServiceType="specialUse".
 */
public class PrayerNotifService extends Service {

    public static boolean isRunning = false;

    static final Object PREFS_LOCK = new Object();

    static final String PREFS      = "PrayerPrefs";
    static final String K_ENABLED  = "enabled";
    /** Sorted JSON array of { label, timeStr, atMs } written by the plugin. */
    static final String K_SCHEDULE = "prayer_schedule";

    static final String ACTION_REFRESH = "com.quranandazan.app.REFRESH_PRAYER_NOTIF";

    private static final String CHANNEL_ID = "NextPrayerChannel";
    private static final int    NOTIF_ID   = 7401;

    private final Handler refreshHandler = new Handler(Looper.getMainLooper());
    private final Runnable refreshTick = new Runnable() {
        @Override public void run() {
            updateNotification();
            refreshHandler.postDelayed(this, 60_000);
        }
    };

    private boolean foregroundReady = false;

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            createNotificationChannel();
            startForeground(NOTIF_ID, buildNotification());
            foregroundReady = true;
            isRunning = true;
        } catch (RuntimeException e) {
            isRunning = false;
            android.util.Log.w("PrayerNotifService", "Foreground promotion denied", e);
            stopSelf();
            return;
        }
        prefs().edit().putBoolean(K_ENABLED, true).apply();
        refreshHandler.postDelayed(refreshTick, 60_000);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!foregroundReady) { stopSelf(); return START_NOT_STICKY; }
        if (intent != null && ACTION_REFRESH.equals(intent.getAction())) {
            updateNotification();
        }
        return START_STICKY;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    /** Local-time YYYY-MM-DD. */
    static String ymd(long ms) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(ms);
        return String.format("%04d-%02d-%02d",
            c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    // ── Lifecycle helpers ───────────────────────────────────────────────────
    static void start(Context ctx) {
        try {
            Intent i = new Intent(ctx, PrayerNotifService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Exception ignored) {}
    }

    static void stop(Context ctx) {
        try {
            ctx.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(K_ENABLED, false).apply();
            ctx.stopService(new Intent(ctx, PrayerNotifService.class));
        } catch (Exception ignored) {}
    }

    /** Re-post the notification after JS writes a fresh schedule. */
    static void refresh(Context ctx) {
        try {
            Intent i = new Intent(ctx, PrayerNotifService.class).setAction(ACTION_REFRESH);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Exception ignored) {}
        try { PrayerWidgetProvider.refreshAll(ctx); } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        isRunning = false;
        refreshHandler.removeCallbacks(refreshTick);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    // ── Notification ─────────────────────────────────────────────────────────
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Next Prayer", NotificationManager.IMPORTANCE_MIN);
            ch.setDescription("Shows your next prayer time in the status bar");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        String content = nextPrayerContent();
        String title;
        if (content == null) {
            title   = "Quran & Azan";
            content = "Open the app and set your location for prayer times";
        } else {
            title = "Next Prayer";
        }
        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 7401, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(content)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(this))
            .setColor(0xFF059B52)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pi)
            .build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) try { nm.notify(NOTIF_ID, buildNotification()); } catch (Exception ignored) {}
    }

    /** Formats the next upcoming prayer, e.g. "Maghrib · 6:12 PM  ·  in 2h 5m". */
    private String nextPrayerContent() {
        String json;
        synchronized (PREFS_LOCK) { json = prefs().getString(K_SCHEDULE, ""); }
        if (json == null || json.isEmpty()) return null;
        try {
            JSONArray arr = new JSONArray(json);
            long now = System.currentTimeMillis();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                long at = o.optLong("atMs", 0);
                if (at <= now) continue;
                String label   = o.optString("label", "");
                String timeStr = o.optString("timeStr", "");
                long mins = Math.max(0, (at - now) / 60_000);
                String inStr = mins < 60 ? (mins + "m") : ((mins / 60) + "h " + (mins % 60) + "m");
                StringBuilder sb = new StringBuilder(label);
                if (!timeStr.isEmpty()) sb.append(" · ").append(timeStr);
                sb.append("  ·  in ").append(inStr);
                return sb.toString();
            }
        } catch (Exception ignored) {}
        return null;
    }
}
