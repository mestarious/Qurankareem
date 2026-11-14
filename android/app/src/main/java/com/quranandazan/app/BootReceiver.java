package com.quranandazan.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.app.PendingIntent;
import android.os.Build;

/**
 * Reschedules all alarms after device reboot.
 * setAlarmClock alarms are cleared on reboot — we persist them and restore here.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action) &&
            !"android.intent.action.QUICKBOOT_POWERON".equals(action)) return;

        // Bring back the "Next Prayer" status notification if a schedule exists.
        if (!ctx.getSharedPreferences(PrayerNotifService.PREFS, Context.MODE_PRIVATE)
                .getString(PrayerNotifService.K_SCHEDULE, "").isEmpty()) {
            PrayerNotifService.start(ctx);
        }

        // Re-arm the "Did you pray?" check-in notifications.
        try { PrayerCheckInReceiver.rescheduleFromPrefs(ctx); } catch (Exception ignored) {}

        SharedPreferences prefs = ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        android.app.AlarmManager am =
            (android.app.AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        long now = System.currentTimeMillis();
        for (java.util.Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            if (!entry.getKey().startsWith("alarm_snooze_time_") || !(entry.getValue() instanceof Long)) continue;
            try {
                int id = Integer.parseInt(entry.getKey().substring("alarm_snooze_time_".length()));
                long at = (Long) entry.getValue();
                if (at > now) AlarmReceiver.scheduleSnooze(ctx, id, at);
                else prefs.edit().remove(entry.getKey()).apply();
            } catch (Exception ignored) {}
        }
        boolean hasRegularAlarm = false;

        // Scan all persisted alarm entries
        for (String key : prefs.getAll().keySet()) {
            if (!key.startsWith("alarm_time_")) continue;
            try {
                int    id    = Integer.parseInt(key.replace("alarm_time_", ""));
                if (prefs.getStringSet("alarm_completed_once", java.util.Collections.emptySet())
                        .contains(String.valueOf(id))) continue;
                long   atMs  = prefs.getLong(key, 0);
                String task  = prefs.getString("alarm_task_"  + id, "");
                String sound = prefs.getString("alarm_sound_" + id, "awakening");

                // Ids below 100000 without a mission are silent daily slots. Only the
                // live ones are restored; retired slots from older builds are erased
                // so they can never fire again.
                boolean isRetention = id < 100000 && !prefs.contains("alarm_mission_" + id);
                if (isRetention && !AlarmReceiver.isLiveSlot(id)) {
                    AlarmReceiver.forget(ctx, id);
                    continue;
                }
                if (atMs <= now) {
                    if (isRetention) {
                        // Missed while the phone was off: move to the next real
                        // occurrence of its set time, never "now".
                        atMs = AlarmReceiver.nextTimeOfDay(prefs.getString("alarm_rtime_" + id, "20:00"));
                        if (atMs <= now) atMs = now + 24L * 60 * 60 * 1000;
                        prefs.edit().putLong(key, atMs).apply();
                    } else {
                        // Regular alarm whose time passed while the phone was off. If it
                        // REPEATS (has a day-of-week list), re-arm it for the next matching
                        // day instead of dropping it until the app is reopened.
                        String daysCsv = prefs.getString("alarm_days_"    + id, "");
                        String timeStr = prefs.getString("alarm_timestr_" + id, "");
                        long next = (!daysCsv.isEmpty() && !timeStr.isEmpty())
                            ? AlarmReceiver.computeNextOccurrence(timeStr, daysCsv) : 0L;
                        if (next > now) {
                            atMs = next;
                            prefs.edit().putLong(key, atMs).apply();
                        } else {
                            continue; // one-time alarm in the past: skip it
                        }
                    }
                }

                Intent alarmIntent = new Intent(ctx, AlarmReceiver.class);
                alarmIntent.putExtra("alarmId", id);
                alarmIntent.putExtra("task",    task);
                alarmIntent.putExtra("sound",   sound);

                PendingIntent pi = PendingIntent.getBroadcast(ctx, id, alarmIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

                // FIX #2 & #3: Retention notifications use setExactAndAllowWhileIdle
                // (no ⏰ clock icon in status bar) with consistent request code id+50000
                // matching the tapPi in AlarmReceiver.handleRetentionNotification.
                if (isRetention) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                        am.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, atMs, pi);
                    } else {
                        am.setExact(android.app.AlarmManager.RTC_WAKEUP, atMs, pi);
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    Intent showIntent = new Intent(ctx, MainActivity.class);
                    showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    PendingIntent showPi = PendingIntent.getActivity(ctx, id + 10000, showIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    am.setAlarmClock(
                        new android.app.AlarmManager.AlarmClockInfo(atMs, showPi), pi);
                    hasRegularAlarm = true;
                } else {
                    am.setExact(android.app.AlarmManager.RTC_WAKEUP, atMs, pi);
                    hasRegularAlarm = true;
                }
            } catch (Exception ignored) {}
        }

        // Re-arm the keep-alive guard after reboot so the OEM can't freeze the app
        // before its first alarm of the day fires. BOOT_COMPLETED is exempt from the
        // background FGS-start restriction.
        if (hasRegularAlarm) AlarmGuardService.start(ctx);
    }
}
