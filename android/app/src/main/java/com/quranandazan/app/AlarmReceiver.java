package com.quranandazan.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/**
 * Fires when an exact alarm triggers.
 *
 * ── Regular alarms (id < 90000) ────────────────────────────────────────────
 *   Starts AlarmRingService as a foreground service (makes noise + fullscreen UI).
 *
 * ── Retention notification alarms (id >= 90000) ────────────────────────────
 *   Posts a motivational notification to the notification tray and re-arms
 *   itself — every 24h by default, except id 90006 (every 3 days).
 *   IDs used:
 *     90004 – Plan Your Day      (6:00 AM, daily)
 *     90005 – Journal Your Day   (8:00 PM, daily)
 *     90006 – Streak Battle      (every 3 days) — brutal winner-vs-loser-streak nudge
 */
public class AlarmReceiver extends BroadcastReceiver {

    private static final String RETENTION_CHANNEL_ID   = "commit_retention";
    private static final String RETENTION_CHANNEL_NAME = "Daily Motivation";
    static final int EVENING_ID = 90005;
    /** A daily notification is shown only if it fires within this long of its set time. */
    private static final int ON_TIME_MINS = 60;

    /** True if this id is one of the scheduled housekeeping / daily slots still in use. */
    static boolean isLiveSlot(int id) {
        return id == EVENING_ID;
    }

    /** Removes every stored trace of a retired slot so nothing can revive it. */
    static void forget(Context ctx, int id) {
        ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE).edit()
            .remove("alarm_time_" + id).remove("alarm_rtime_" + id)
            .remove("alarm_task_" + id).remove("alarm_sound_" + id).apply();
        android.app.AlarmManager am = (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, id, new Intent(ctx, AlarmReceiver.class),
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (am != null && pi != null) { am.cancel(pi); pi.cancel(); }
    }

    /** True if "now" is within ON_TIME_MINS after the given wall-clock time today. */
    static boolean onTime(int hour, int minute) {
        java.util.Calendar c = java.util.Calendar.getInstance();
        int now = c.get(java.util.Calendar.HOUR_OF_DAY) * 60 + c.get(java.util.Calendar.MINUTE);
        int late = now - (hour * 60 + minute);
        return late >= -1 && late <= ON_TIME_MINS;
    }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        int    alarmId = intent.getIntExtra("alarmId", 8001);
        String task    = intent.getStringExtra("task");
        String sound   = intent.getStringExtra("sound");

        // ── Retention notification path ──────────────────────────────────────
        // Silent retention notifications use IDs < 100000 (9001–9007, 90001–90003 etc).
        // Real commitment alarms always use IDs >= 100000 (100000 + id % 900000).
        // Any ID below 100000 must NOT ring — route it to the silent notification path.
        SharedPreferences prefs = ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        if (prefs.getStringSet("alarm_completed_once", java.util.Collections.emptySet())
                .contains(String.valueOf(alarmId))) return;
        if (alarmId < 100000 && !prefs.contains("alarm_mission_" + alarmId)) {
            // Only the 8:00 PM reflection is a live daily slot. Every other id in
            // this range is a retired slot from an older build: drop it for good
            // instead of posting it and re-arming it for tomorrow.
            if (alarmId == EVENING_ID) handleRetentionNotification(ctx, alarmId, task, sound);
            else forget(ctx, alarmId);
            return;
        }

        // ── Regular alarm path ──────────────────────────────────────────────
        if ((task  == null || task.isEmpty()))
            task  = prefs.getString("alarm_task_"  + alarmId, "Alarm");
        if ((sound == null || sound.isEmpty()) && alarmId >= 0)
            sound = prefs.getString("alarm_sound_" + alarmId, "awakening");

        if (!intent.getBooleanExtra("snoozed", false)) {
            prefs.edit().putInt("alarm_snz_count_" + alarmId, 0).apply();
        }

        // Start the ring service (foreground) — keeps the process alive, plays the
        // chosen sound, and posts a full-screen-intent notification as a fallback.
        Intent svc = new Intent(ctx, AlarmRingService.class);
        svc.putExtra("alarmId", alarmId);
        svc.putExtra("task",    task  != null ? task  : "Alarm");
        svc.putExtra("sound",   sound != null ? sound : "awakening");
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(svc);
            } else {
                ctx.startService(svc);
            }
        } catch (Exception ignored) {}

        // The mission UI is now owned by AlarmRingService, which raises it as a
        // TYPE_APPLICATION_OVERLAY window (reliable) and falls back to launching
        // AlarmRingActivity only when the overlay permission is missing. We must NOT
        // launch the activity directly here too, or it would race / double the
        // overlay.

        if (intent.getBooleanExtra("snoozed", false)) {
            prefs.edit().remove("alarm_snooze_time_" + alarmId).apply();
            return; // the normal occurrence already armed the next repeating day
        }
        // ── Re-arm repeating alarms ──────────────────────────────────────────
        // Day-of-week repeats (e.g. Weekdays) must re-arm for the NEXT matching day
        // here, on fire — otherwise a weekly alarm would ring once and never again
        // if it was dismissed from the native lock-screen UI (app closed).
        String daysCsv = prefs.getString("alarm_days_" + alarmId, "");
        String timeStr = prefs.getString("alarm_timestr_" + alarmId, "");
        long nextTime = 0L;
        if (!daysCsv.isEmpty() && !timeStr.isEmpty()) {
            nextTime = computeNextOccurrence(timeStr, daysCsv);
        } else {
            long repeatInterval = prefs.getLong("alarm_repeat_" + alarmId, 0L);
            if (repeatInterval > 0) nextTime = System.currentTimeMillis() + repeatInterval;
        }
        if (nextTime > 0 && nextTime > System.currentTimeMillis()) {
            prefs.edit().putLong("alarm_time_" + alarmId, nextTime).apply();
            Intent reArm = new Intent(ctx, AlarmReceiver.class);
            reArm.putExtra("alarmId", alarmId);
            reArm.putExtra("task",    task);
            reArm.putExtra("sound",   sound);
            android.app.PendingIntent pi = android.app.PendingIntent.getBroadcast(
                ctx, alarmId, reArm,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
            android.app.AlarmManager am =
                (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && am.canScheduleExactAlarms()) {
                        Intent showIntent = new Intent(ctx, MainActivity.class);
                        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        android.app.PendingIntent showPi = android.app.PendingIntent.getActivity(
                            ctx, alarmId + 10000, showIntent,
                            android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
                        am.setAlarmClock(new android.app.AlarmManager.AlarmClockInfo(nextTime, showPi), pi);
                    } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, nextTime, pi);
                    } else {
                        am.setExact(android.app.AlarmManager.RTC_WAKEUP, nextTime, pi);
                    }
                } catch (Exception ignored) {}
            }
        }
    }

    // Snoozes use their own Intent identity to avoid colliding with other alarms.
    private static Intent snoozeIntent(Context ctx, int id) {
        return new Intent(ctx, AlarmReceiver.class)
            .setData(android.net.Uri.parse("quranandazan://snooze/" + id))
            .putExtra("alarmId", id).putExtra("snoozed", true);
    }

    static boolean scheduleSnooze(Context ctx, int id, long at) {
        android.app.AlarmManager am = (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        try {
            PendingIntent pi = PendingIntent.getBroadcast(ctx, id, snoozeIntent(ctx, id),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, at, pi);
            ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE).edit()
                .putLong("alarm_snooze_time_" + id, at).apply();
            return true;
        } catch (Exception e) { return false; }
    }

    static void cancelSnooze(Context ctx, int id) {
        android.app.AlarmManager am = (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            PendingIntent pi = PendingIntent.getBroadcast(ctx, id, snoozeIntent(ctx, id),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) { am.cancel(pi); pi.cancel(); }
            // Clean up snoozes created by previous versions.
            PendingIntent legacy = PendingIntent.getBroadcast(ctx, id + 99999,
                new Intent(ctx, AlarmReceiver.class),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (legacy != null && !ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                    .contains("alarm_task_" + (id + 99999))) { am.cancel(legacy); legacy.cancel(); }
        }
        ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE).edit()
            .remove("alarm_snooze_time_" + id).apply();
    }

    /**
     * Computes the next epoch-ms for the given "HH:MM" time on the next day whose
     * Calendar.DAY_OF_WEEK-1 (0=Sun..6=Sat) is in the CSV day list, strictly after now.
     */
    static long computeNextOccurrence(String timeStr, String daysCsv) {
        try {
            String[] hm = timeStr.split(":");
            int hh = Integer.parseInt(hm[0].trim());
            int mm = Integer.parseInt(hm[1].trim());
            java.util.Set<Integer> days = new java.util.HashSet<>();
            for (String d : daysCsv.split(",")) {
                if (!d.trim().isEmpty()) days.add(Integer.parseInt(d.trim()));
            }
            if (days.isEmpty()) return 0L;
            java.util.Calendar c = java.util.Calendar.getInstance();
            c.set(java.util.Calendar.SECOND, 0);
            c.set(java.util.Calendar.MILLISECOND, 0);
            c.set(java.util.Calendar.HOUR_OF_DAY, hh);
            c.set(java.util.Calendar.MINUTE, mm);
            long now = System.currentTimeMillis();
            for (int i = 0; i <= 7; i++) {
                java.util.Calendar cand = (java.util.Calendar) c.clone();
                cand.add(java.util.Calendar.DAY_OF_YEAR, i);
                int dow = cand.get(java.util.Calendar.DAY_OF_WEEK) - 1; // 0=Sun
                if (days.contains(dow) && cand.getTimeInMillis() > now) {
                    return cand.getTimeInMillis();
                }
            }
        } catch (Exception ignored) {}
        return 0L;
    }

    /**
     * Posts a silent motivational notification and re-arms the alarm for tomorrow.
     *
     * @param alarmId  The retention alarm ID (90001, 90002, or 90003)
     * @param title    Notification title (stored in "task" field)
     * @param body     Notification body (stored in "sound" field — repurposed)
     */
    private void handleRetentionNotification(Context ctx, int alarmId, String title, String body) {
        // Read from prefs if extras are missing (process was killed)
        SharedPreferences prefs = ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        if (title == null || title.isEmpty())
            title = prefs.getString("alarm_task_"  + alarmId, "Time to commit. 💪");
        if (body  == null || body.isEmpty())
            body  = prefs.getString("alarm_sound_" + alarmId, "Open Commit and check in.");

        // Ensure notification channel exists (Android 8+)
        NotificationManager nm =
            (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                RETENTION_CHANNEL_ID,
                RETENTION_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            );
            ch.setDescription("Daily motivation and streak reminders from Commit.");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }

        // Tap-on-notification opens the app
        Intent openApp = new Intent(ctx, MainActivity.class);
        openApp.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tapPi = PendingIntent.getActivity(
            ctx, alarmId + 50000, openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // If the phone delivered this late (Doze, reboot, battery saver) skip
        // today's post so it never shows up at a random hour, and just re-arm.
        String setTime = prefs.getString("alarm_rtime_" + alarmId, "");
        if (setTime.isEmpty()) {
            setTime = "20:00";
            prefs.edit().putString("alarm_rtime_" + alarmId, setTime).apply();
        }
        boolean show = true;
        try {
            String[] hm = setTime.split(":");
            show = onTime(Integer.parseInt(hm[0].trim()), Integer.parseInt(hm[1].trim()));
        } catch (Exception ignored) {}

        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, RETENTION_CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(ctx))
            .setColor(0xFF059B52)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(tapPi)
            .setVibrate(new long[]{0, 300, 150, 300});

        if (show) {
            try {
                nm.notify(alarmId, builder.build());
            } catch (Exception ignored) {}
        }

        // ── Re-arm anchored to the stored wall-clock time, not fireTime+interval.
        // On aggressive battery-management phones (Xiaomi/Infinix/Samsung), the OS
        // can defer the alarm into a Doze maintenance window (~2-4 AM). Re-arming at
        // currentTime+24h then locks every future delivery to 3 AM. Instead, we
        // re-anchor to the originally scheduled HH:MM so the notification stays at
        // the intended evening time even after one or more deferred deliveries.
        String rtime = prefs.getString("alarm_rtime_" + alarmId, "");
        long nextMs;
        if (!rtime.isEmpty()) {
            nextMs = nextTimeOfDay(rtime);
            // 90006 = streak-battle slot: fires every 3 days, so skip 2 extra days.
            if (alarmId == 90006 && nextMs > 0) nextMs += 2L * 24 * 60 * 60 * 1000;
        } else {
            // Legacy fallback: no rtime stored yet (old installs).
            long intervalMs = (alarmId == 90006) ? 72L * 60 * 60 * 1000 : 24L * 60 * 60 * 1000;
            nextMs = System.currentTimeMillis() + intervalMs;
        }
        if (nextMs <= System.currentTimeMillis()) nextMs = System.currentTimeMillis() + 24L * 60 * 60 * 1000;
        prefs.edit().putLong("alarm_time_" + alarmId, nextMs).apply();

        Intent reArm = new Intent(ctx, AlarmReceiver.class);
        reArm.putExtra("alarmId", alarmId);
        reArm.putExtra("task",    title);
        reArm.putExtra("sound",   body);

        PendingIntent pi = PendingIntent.getBroadcast(
            ctx, alarmId, reArm,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        android.app.AlarmManager am =
            (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        // setExactAndAllowWhileIdle, not setAlarmClock: no ⏰ icon in the status bar.
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, nextMs, pi);
            } else {
                am.setExact(android.app.AlarmManager.RTC_WAKEUP, nextMs, pi);
            }
        } catch (Exception ignored) {}
    }

    /** Returns the next future epoch-ms for a "HH:MM" wall-clock time.
     *  If parsing fails, returns 0 so the caller can fall back to interval math. */
    static long nextTimeOfDay(String hhmm) {
        try {
            String[] p = hhmm.split(":");
            int hh = Integer.parseInt(p[0].trim());
            int mm = Integer.parseInt(p[1].trim());
            java.util.Calendar c = java.util.Calendar.getInstance();
            c.set(java.util.Calendar.HOUR_OF_DAY, hh);
            c.set(java.util.Calendar.MINUTE, mm);
            c.set(java.util.Calendar.SECOND, 0);
            c.set(java.util.Calendar.MILLISECOND, 0);
            // If the time has already passed today (with 60s buffer), schedule for tomorrow.
            if (c.getTimeInMillis() <= System.currentTimeMillis() + 60_000L) {
                c.add(java.util.Calendar.DAY_OF_YEAR, 1);
            }
            return c.getTimeInMillis();
        } catch (Exception e) { return 0L; }
    }

    public static void cancelNotification(Context ctx, int alarmId) {
        // Stop the ring service
        Intent svc = new Intent(ctx, AlarmRingService.class);
        svc.setAction("STOP");
        try { ctx.startService(svc); } catch (Exception ignored) {}
        android.app.NotificationManager nm =
            (android.app.NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(alarmId > 0 ? alarmId : 8001);
    }

    /**
     * Record that an alarm was SUCCESSFULLY dismissed (mission completed) so the
     * JS layer can (a) credit the daily "alarm" win-condition and (b) auto-complete
     * the associated task (req #5). Written to "AlarmData" prefs; consumed by
     * AzanPlugin.getAlarmDismissData(). Called from BOTH dismiss paths
     * (AlarmMissionGate overlay + AlarmRingActivity fallback).
     */
    public static synchronized void recordDismissal(Context ctx, int alarmId) {
        SharedPreferences p = ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        String today = PrayerNotifService.ymd(System.currentTimeMillis());
        java.util.Set<String> ids = new java.util.HashSet<>();
        if (today.equals(p.getString("alarm_last_dismiss_ymd", ""))) {
            ids.addAll(p.getStringSet("alarm_dismiss_commitments", java.util.Collections.emptySet()));
        }
        if (p.contains("alarm_commitment_" + alarmId)) {
            ids.add(String.valueOf(p.getLong("alarm_commitment_" + alarmId, 0L)));
        }
        java.util.Set<String> completed = new java.util.HashSet<>(
            p.getStringSet("alarm_completed_once", java.util.Collections.emptySet()));
        if (!p.contains("alarm_commitment_" + alarmId)
                && p.getString("alarm_days_" + alarmId, "").isEmpty()) {
            completed.add(String.valueOf(alarmId));
        }
        p.edit().putStringSet("alarm_completed_once", completed)
            .putString("alarm_last_dismiss_ymd", today)
            .putStringSet("alarm_dismiss_commitments", ids)
            .remove("alarm_pending_tasks").apply();
    }
}
