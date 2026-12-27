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

    private static final String CHANNEL_ID = "NextAzanChannel";
    private static final int    NOTIF_ID   = 7401;

    private final Handler refreshHandler = new Handler(Looper.getMainLooper());
    private final Runnable refreshTick = new Runnable() {
        @Override public void run() {
            updateNotification();
            refreshHandler.postDelayed(this, nextRefreshMs());
        }
    };

    /** Every minute, and right after an adhan, so the countdown always runs to the next one. */
    private long nextRefreshMs() {
        long now = System.currentTimeMillis();
        JSONObject next = nextPrayer(this, now);
        return next == null ? 60_000 : Math.min(60_000, next.optLong("atMs", 0) - now + 500);
    }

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
        refreshHandler.postDelayed(refreshTick, nextRefreshMs());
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
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        // DEFAULT importance without sound: MIN hid the status-bar icon and put the
        // timer at the bottom of the shade. Android never lets an app raise an
        // existing channel, so the old one is replaced.
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID,
            UiText.isAr(this) ? "الأذان القادم" : "Next azan", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Countdown to the next azan at the top of your phone");
        ch.setSound(null, null);
        ch.enableVibration(false);
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);
        try { nm.deleteNotificationChannel("NextPrayerChannel"); } catch (RuntimeException ignored) {}
    }

    private Notification buildNotification() {
        boolean ar = UiText.isAr(this);
        long now = System.currentTimeMillis();
        JSONObject next = nextPrayer(this, now);
        Intent open = new Intent(this, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        Intent repost = new Intent(this, PrayerNotifService.class).setAction(ACTION_REFRESH);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(this))
            .setColor(0xFF059B52)
            .setColorized(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(PendingIntent.getActivity(this, NOTIF_ID, open, flags))
            // Android 14+ lets an ongoing notification be swiped away: put it back.
            .setDeleteIntent(PendingIntent.getService(this, NOTIF_ID, repost, flags));
        if (next == null) {
            return b.setShowWhen(false)
                .setContentTitle(ar ? "الأذان القادم" : "Next azan")
                .setContentText(ar ? "افتح التطبيق لتحديث أوقات الصلاة" : "Open the app to update your prayer times")
                .build();
        }
        long at = next.optLong("atMs", 0);
        return b.setContentTitle((ar ? "الأذان القادم: " : "Next azan: ") + next.optString("label", "")
                + " · " + next.optString("timeStr", ""))
            .setContentText(timeLeft(ar, at - now))
            .setWhen(at)
            .setShowWhen(true)
            .setUsesChronometer(true)
            .setChronometerCountDown(true)
            .build();
    }

    static String timeLeft(boolean ar, long ms) {
        long mins = Math.max(0, ms / 60_000), h = mins / 60, m = mins % 60;
        if (ar) return "بعد " + (h > 0 ? UiText.num(true, h) + " س " : "") + UiText.num(true, m) + " د";
        return "in " + (h > 0 ? h + "h " : "") + m + "m";
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) try { nm.notify(NOTIF_ID, buildNotification()); } catch (Exception ignored) {}
    }

    /** The first prayer after now in the JS-written schedule, or null. Also used by the widget. */
    static JSONObject nextPrayer(Context ctx, long now) {
        String json;
        synchronized (PREFS_LOCK) {
            json = ctx.getSharedPreferences(PREFS, MODE_PRIVATE).getString(K_SCHEDULE, "");
        }
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                if (o.optLong("atMs", 0) > now) return o;
            }
        } catch (Exception ignored) { /* no schedule yet */ }
        return null;
    }
}
