package com.quranandazan.app;

import android.Manifest;
import android.app.AppOpsManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.app.PendingIntent;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;

@CapacitorPlugin(name = "AzanNative")
public class AzanPlugin extends Plugin {

    private static final String PREFS = "AzanPrefs";

    private android.speech.tts.TextToSpeech tts;
    private boolean ttsReady = false;
    private String  ttsPending = null;

    private synchronized void ensureTts() {
        if (tts != null) return;
        tts = new android.speech.tts.TextToSpeech(getContext().getApplicationContext(), status -> {
            synchronized (AzanPlugin.this) {
                ttsReady = status == android.speech.tts.TextToSpeech.SUCCESS;
                if (ttsReady) {
                    try {
                        tts.setAudioAttributes(new android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_ALARM)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build());
                        tts.setLanguage(java.util.Locale.getDefault());
                    } catch (Exception ignored) {}
                    if (ttsPending != null) {
                        try { tts.speak(ttsPending, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "d360tts"); }
                        catch (Exception ignored) {}
                        ttsPending = null;
                    }
                }
            }
        });
    }

    protected void handleOnDestroy() {
        synchronized (this) {
            if (tts != null) { try { tts.shutdown(); } catch (Exception ignored) {} tts = null; ttsReady = false; }
        }
        super.handleOnDestroy();
    }

    private void openIntent(Intent i) {
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }

    private boolean isBatteryOptimized() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        }
        return true;
    }

    private boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return getContext().checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                == android.content.pm.PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    // ── Helpers ────────────────────────────────────────────────────
    private boolean checkDnd() {
        try {
            android.app.NotificationManager nm =
                (android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            return nm != null && nm.isNotificationPolicyAccessGranted();
        } catch (Exception e) { return false; }
    }

    private boolean hasOverlay() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(getContext());
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) { call.resolve(); return; }
        synchronized (this) {
            ensureTts();
            if (ttsReady) {
                try { tts.speak(text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "d360tts"); }
                catch (Exception ignored) {}
            } else {
                ttsPending = text;   // first-ever call: spoken the moment init completes
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        synchronized (this) {
            ttsPending = null;
            if (tts != null && ttsReady) { try { tts.stop(); } catch (Exception ignored) {} }
        }
        call.resolve();
    }

    @PluginMethod
    public void checkPermissions(PluginCall call) {
        JSObject r = new JSObject();
        r.put("overlay",           hasOverlay());
        r.put("batteryOptimized",  isBatteryOptimized());
        r.put("notifications",     hasNotificationPermission());
        r.put("dnd",               checkDnd());
        call.resolve(r);
    }

    @PluginMethod public void openBatterySettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getContext().getPackageName()));
                openIntent(i);
            }
        } catch (Exception e) {
            // Fallback to general battery settings
            openIntent(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        call.resolve();
    }

    // Opens THIS app's App Info page (where the Location permission toggle lives).
    @PluginMethod public void openAppSettings(PluginCall call) {
        try {
            openIntent(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName())));
        } catch (Exception e) {
            try { openIntent(new Intent(Settings.ACTION_SETTINGS)); } catch (Exception ignored) {}
        }
        call.resolve();
    }

    // Opens the device's Location/GPS master-toggle screen.
    @PluginMethod public void openLocationSettings(PluginCall call) {
        try {
            openIntent(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
        } catch (Exception e) {
            try {
                openIntent(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getContext().getPackageName())));
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    // Whether the device's Location (GPS) master switch is ON — independent of
    // whether THIS app holds the location permission. Lets the prayer-times gate
    // show the "Turn on Location" step as done (green) the moment GPS is enabled.
    @PluginMethod public void isLocationEnabled(PluginCall call) {
        boolean on = false;
        try {
            LocationManager lm = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                on = lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                  || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            }
        } catch (Exception ignored) {}
        JSObject r = new JSObject();
        r.put("enabled", on);
        call.resolve(r);
    }

    // Native location via Android's LocationManager — the low-level system API
    // Maps uses. Does NOT need Google Play Services (works when the Capacitor
    // fused-location plugin fails on Redmi/Transsion ROMs) and uses the REAL
    // Android permission check instead of the plugin's unreliable one. Returns a
    // cached last-known fix instantly when available, else waits for a fresh one.
    @PluginMethod public void getDeviceLocation(PluginCall call) {
        Context ctx = getContext();
        boolean granted =
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!granted) { call.reject("permission-denied"); return; }

        final LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) { call.reject("no-location-manager"); return; }

        // 1. Best last-known fix across all enabled providers — usually instant.
        try {
            Location best = null;
            for (String prov : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(prov);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            }
            if (best != null) {
                JSObject r = new JSObject();
                r.put("lat", best.getLatitude());
                r.put("lng", best.getLongitude());
                call.resolve(r);
                return;
            }
        } catch (SecurityException e) { call.reject("security: " + e.getMessage()); return; }

        // 2. No cached fix — request a single fresh update with a 20s timeout.
        final boolean[] done = { false };
        final Handler handler = new Handler(Looper.getMainLooper());
        final LocationListener listener = new LocationListener() {
            @Override public void onLocationChanged(Location loc) {
                if (done[0]) return; done[0] = true;
                try { lm.removeUpdates(this); } catch (Exception ignored) {}
                JSObject r = new JSObject();
                r.put("lat", loc.getLatitude());
                r.put("lng", loc.getLongitude());
                call.resolve(r);
            }
            @Override public void onProviderDisabled(String p) {}
            @Override public void onProviderEnabled(String p) {}
            @Override public void onStatusChanged(String p, int s, Bundle b) {}
        };
        handler.post(() -> {
            boolean any = false;
            // One provider at a time: with only approximate location allowed, GPS
            // throws and must not stop the network provider from being tried.
            for (String prov : new String[] { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER }) {
                try {
                    if (!lm.isProviderEnabled(prov)) continue;
                    lm.requestLocationUpdates(prov, 0, 0, listener, Looper.getMainLooper());
                    any = true;
                } catch (SecurityException | IllegalArgumentException ignored) {}
            }
            if (!any && !done[0]) { done[0] = true; call.reject("location-services-off"); }
        });
        handler.postDelayed(() -> {
            if (done[0]) return; done[0] = true;
            try { lm.removeUpdates(listener); } catch (Exception ignored) {}
            call.reject("timeout");
        }, 20000);
    }

    // Receives the upcoming prayer schedule (JSON array of {label,timeStr,atMs})
    // from JS and hands it to the persistent-notification service. Steps keep
    // counting; only the notification's text changes to the next prayer.
    @PluginMethod public void setUiLanguage(PluginCall call) {
        String lang = call.getString("lang", "en");
        getContext().getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().putString("ui_lang", "ar".equals(lang) ? "ar" : "en").apply();
        call.resolve();
    }

    @PluginMethod public void setPrayerSchedule(PluginCall call) {
        String json = call.getString("json", "");
        try {
            getContext().getSharedPreferences(PrayerNotifService.PREFS, Context.MODE_PRIVATE)
                .edit().putString(PrayerNotifService.K_SCHEDULE, json).apply();
            PrayerNotifService.refresh(getContext());
            PrayerWidgetProvider.refreshAll(getContext());
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod public void setAdhanVolume(PluginCall call) {
        // Persisted loudness (0–100) the AlarmRingService applies when it plays a
        // prayer-adhan alarm, so the adhan is gentler and user-adjustable.
        int pct = call.getInt("percent", 70);
        if (pct < 0) pct = 0;
        if (pct > 100) pct = 100;
        try {
            android.content.SharedPreferences.Editor ed = getContext()
                .getSharedPreferences("AlarmData", Context.MODE_PRIVATE).edit()
                .putInt("adhan_volume_pct", pct);
            // Optional: skip the adhan while the phone is on silent / vibrate / DND.
            Boolean follow = call.getBoolean("followSilent");
            if (follow != null) ed.putBoolean("adhan_follow_silent", follow);
            ed.apply();
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod public void openManufacturerBatterySettings(PluginCall call) {
        // Handles Samsung, MIUI, OPPO, Huawei, etc.
        String manufacturer = Build.MANUFACTURER.toLowerCase();
        Intent i = null;
        try {
            if (manufacturer.contains("samsung")) {
                i = getContext().getPackageManager().getLaunchIntentForPackage("com.samsung.android.lool");
            } else if (manufacturer.contains("xiaomi") || manufacturer.contains("miui")) {
                i = new Intent();
                i.setComponent(new android.content.ComponentName("com.miui.securitycenter",
                    "com.miui.permcenter.autostart.AutoStartManagementActivity"));
            } else if (manufacturer.contains("oppo")) {
                i = new Intent();
                i.setComponent(new android.content.ComponentName("com.coloros.safecenter",
                    "com.coloros.safecenter.permission.startup.FakeActivity"));
            } else if (manufacturer.contains("vivo")) {
                i = new Intent();
                i.setComponent(new android.content.ComponentName("com.vivo.permissionmanager",
                    "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"));
            } else if (manufacturer.contains("huawei")) {
                i = new Intent();
                i.setComponent(new android.content.ComponentName("com.huawei.systemmanager",
                    "com.huawei.systemmanager.optimize.process.ProtectActivity"));
            } else if (manufacturer.contains("oneplus")) {
                i = new Intent();
                i.setComponent(new android.content.ComponentName("com.oneplus.security",
                    "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"));
            }
        } catch (Exception ignored) {}

        if (i != null) {
            try { i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK); getContext().startActivity(i); }
            catch (Exception e) { openIntent(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); }
        } else {
            openIntent(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        }
        call.resolve();
    }

    @PluginMethod
    public void scheduleAlarm(PluginCall call) {
        try {
            int    id    = call.getInt("id",    0);
            long   atMs  = call.getLong("atMs", 0L);
            String task  = call.getString("task",  "");
            String sound = call.getString("sound", "awakening");

            if (atMs <= System.currentTimeMillis()) {
                call.resolve(); return;
            }

            // A fired adhan moves its saved time forward, so one still in the past never reached us.
            SharedPreferences saved = getContext().getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
            long lastDue = saved.getLong("alarm_time_" + id, 0L);
            if (lastDue > 0 && System.currentTimeMillis() - lastDue > 120_000L) {
                AlarmReceiver.logAdhan(getContext(), id, saved.getString("alarm_task_" + id, task), "missed", lastDue);
            }

            // Persist alarm data so AlarmReceiver / AlarmRingActivity can read it
            // even if the app process is killed.
            android.content.SharedPreferences.Editor ed =
                getContext().getSharedPreferences("AlarmData", android.content.Context.MODE_PRIVATE).edit();
            android.content.SharedPreferences alarmPrefs = getContext()
                .getSharedPreferences("AlarmData", android.content.Context.MODE_PRIVATE);
            java.util.Set<String> completed = new java.util.HashSet<>(
                alarmPrefs.getStringSet("alarm_completed_once", java.util.Collections.emptySet()));
            completed.remove(String.valueOf(id));
            ed.putStringSet("alarm_completed_once", completed);
            Long commitmentId = call.getLong("commitmentId");
            if (commitmentId == null) ed.remove("alarm_commitment_" + id);
            else ed.putLong("alarm_commitment_" + id, commitmentId);
            ed.putString("alarm_task_"  + id, task);
            ed.putString("alarm_sound_" + id, sound);
            ed.putLong("alarm_time_"    + id, atMs);
            JSArray futureTimes = call.getArray("futureTimes");
            StringBuilder dates = new StringBuilder();
            if (futureTimes != null) {
                for (int j = 0; j < futureTimes.length(); j++) {
                    if (j > 0) dates.append(',');
                    dates.append(futureTimes.getLong(j));
                }
            }
            ed.putString("alarm_dates_" + id, dates.toString());

            // ── Full config so the native lock-screen ring honours user settings ──
            ed.putString("alarm_timestr_" + id, call.getString("timeStr", ""));
            JSArray daysArr = call.getArray("days");
            StringBuilder daysCsv = new StringBuilder();
            if (daysArr != null) {
                for (int j = 0; j < daysArr.length(); j++) {
                    if (j > 0) daysCsv.append(",");
                    try { daysCsv.append(daysArr.getInt(j)); } catch (Exception ignored) {}
                }
            }
            ed.putString("alarm_days_"   + id, daysCsv.toString());
            ed.putString("alarm_mission_" + id, call.getString("mission", "dismiss_no_mission"));
            ed.putInt("alarm_mauto_"     + id, call.getInt("missionAutoDismissSecs", 0));
            ed.putBoolean("alarm_snz_en_" + id, Boolean.TRUE.equals(call.getBoolean("snoozeEnabled", true)));
            ed.putInt("alarm_snz_dur_"   + id, call.getInt("snoozeDurationMins", 5));
            ed.putInt("alarm_snz_lim_"   + id, call.getInt("snoozeLimit", 0));
            ed.putBoolean("alarm_vibrate_" + id, Boolean.TRUE.equals(call.getBoolean("vibration", true)));
            ed.putInt("alarm_snz_count_" + id, 0);   // reset snooze counter on a fresh schedule
            // Voice alarm: only overwrite when the caller provides the option, so
            // native re-arms/snoozes (which don't pass it) keep the saved message.
            String voiceMsg = call.getString("voiceMessage", null);
            if (voiceMsg != null) ed.putString("alarm_voice_" + id, voiceMsg);
            ed.apply();

            // Intent that fires when alarm triggers
            Intent intent = new Intent(getContext(), AlarmReceiver.class);
            intent.putExtra("alarmId", id);
            intent.putExtra("task",    task);
            intent.putExtra("sound",   sound);

            PendingIntent pi = PendingIntent.getBroadcast(
                getContext(), id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            android.app.AlarmManager am = (android.app.AlarmManager)
                getContext().getSystemService(android.content.Context.ALARM_SERVICE);
            if (am == null) { call.resolve(); return; }

            // Android 12+ requires special access for exact alarms. Use an
            // inexact wakeup when that access is unavailable.
            boolean canExact = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                canExact = am.canScheduleExactAlarms();
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && canExact) {
                // setAlarmClock = highest priority, shows ⏰, never deferred, wakes device
                Intent showIntent = new Intent(getContext(), MainActivity.class);
                showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                PendingIntent showPi = PendingIntent.getActivity(
                    getContext(), id + 10000, showIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                android.app.AlarmManager.AlarmClockInfo clockInfo =
                    new android.app.AlarmManager.AlarmClockInfo(atMs, showPi);
                am.setAlarmClock(clockInfo, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.setExact(android.app.AlarmManager.RTC_WAKEUP, atMs, pi);
            }

            // Keep the process unfreezable so this alarm actually fires on OEMs
            // (Transsion/Infinix "Hiber", etc.) that hibernate background apps and
            // silently defer their alarms. Only real wake alarms need this — not the
            // silent retention notifications. Real alarm IDs are always >= 100000
            // (Date.now() for AlarmManager, 100000+(id%900000) for CommitmentsAlarms).
            AlarmGuardService.start(getContext());
            AlarmReceiver.ensureRecovery(getContext());

            call.resolve();
        } catch (Exception e) {
            call.reject("scheduleAlarm failed: " + e.getMessage());
        }
    }

    @PluginMethod public void setWindowColor(PluginCall call) {
        final int color;
        try { color = android.graphics.Color.parseColor(call.getString("color", "")); }
        catch (RuntimeException e) { call.reject("bad color"); return; }
        getActivity().runOnUiThread(() -> getActivity().getWindow()
            .setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(color)));
        call.resolve();
    }

    @PluginMethod public void vibrate(PluginCall call) {
        android.os.Vibrator v = (android.os.Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
        int ms = Math.max(1, Math.min(1000, call.getInt("ms", 50)));
        try {
            if (v != null && v.hasVibrator()) {
                android.media.AudioAttributes aa = new android.media.AudioAttributes.Builder()
                    .setUsage(Boolean.TRUE.equals(call.getBoolean("alarm", false))
                        ? android.media.AudioAttributes.USAGE_ALARM : android.media.AudioAttributes.USAGE_MEDIA).build();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    v.vibrate(android.os.VibrationEffect.createOneShot(ms, android.os.VibrationEffect.DEFAULT_AMPLITUDE), aa);
                } else v.vibrate(ms, aa);
            }
            call.resolve();
        } catch (RuntimeException e) { call.reject("Vibration failed", e); }
    }

    /** Recent adhans and why Android last closed the app, for Settings. */
    @PluginMethod
    public void getAdhanLog(PluginCall call) {
        JSObject r = new JSObject();
        r.put("log", getContext().getSharedPreferences("AdhanLog", Context.MODE_PRIVATE).getString("log", "[]"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                android.app.ActivityManager am = (android.app.ActivityManager)
                    getContext().getSystemService(Context.ACTIVITY_SERVICE);
                java.util.List<android.app.ApplicationExitInfo> exits =
                    am.getHistoricalProcessExitReasons(getContext().getPackageName(), 0, 1);
                if (!exits.isEmpty()) {
                    r.put("exitAt", exits.get(0).getTimestamp());
                    r.put("exitReason", exits.get(0).getReason());
                }
            } catch (Exception ignored) {}
        }
        call.resolve(r);
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        try {
            int id = call.getInt("id", 0);
            Intent intent = new Intent(getContext(), AlarmReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(
                getContext(), id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            android.app.AlarmManager am = (android.app.AlarmManager)
                getContext().getSystemService(android.content.Context.ALARM_SERVICE);
            if (am != null) am.cancel(pi);
            AlarmReceiver.cancelSnooze(getContext(), id);
            // Never stop the ring service here: every app open re-syncs through
            // cancelAlarm, which cut the adhan off mid-recitation. stopAlarm does that.
            // §2g: wipe all alarm_* keys for this id so BootReceiver cannot re-arm it
            SharedPreferences prefs = getContext().getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
            SharedPreferences.Editor editor = prefs.edit();
            // The old mission keys (mdiff, mmath, …) are no longer written but are
            // still wiped here so alarms saved by older versions are cleaned up.
            String[] cancelSuffixes = {"alarm_time_","alarm_dates_","alarm_rtime_","alarm_days_","alarm_timestr_","alarm_commitment_","alarm_task_",
                "alarm_sound_","alarm_mission_","alarm_mdiff_","alarm_mmath_","alarm_mtap_",
                "alarm_mshake_","alarm_mtype_","alarm_mauto_","alarm_snz_en_","alarm_snz_dur_",
                "alarm_snz_lim_","alarm_snz_count_","alarm_vibrate_","alarm_voice_","alarm_mwalk_","alarm_mtasbih_"};
            for (String prefix : cancelSuffixes) editor.remove(prefix + id);
            editor.apply();
            call.resolve();
        } catch (Exception e) {
            call.reject("cancelAlarm failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopAlarm(PluginCall call) {
        // Stop the currently ringing alarm (called from the ring UI dismiss button)
        try {
            Intent svc = new Intent(getContext(), AlarmRingService.class);
            svc.setAction("STOP");
            getContext().startService(svc);
            int id = call.getInt("id", 0);
            if (id > 0) AlarmReceiver.cancelNotification(getContext(), id);
            call.resolve();
        } catch (Exception e) {
            call.reject("stopAlarm failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canScheduleExactAlarms(PluginCall call) {
        JSObject r = new JSObject();
        boolean can = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            android.app.AlarmManager am = (android.app.AlarmManager)
                getContext().getSystemService(Context.ALARM_SERVICE);
            can = am != null && am.canScheduleExactAlarms();
        }
        r.put("granted", can);
        call.resolve(r);
    }

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent i = new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                i.setData(android.net.Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("requestExactAlarmPermission failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canUseFullScreenIntent(PluginCall call) {
        JSObject r = new JSObject();
        boolean can = true;
        // Android 14 (API 34) gates full-screen intents behind a per-app permission.
        // Without it, an alarm's full-screen ring degrades to an auto-dismissing
        // heads-up notification — exactly "small notification that vanishes, no ring".
        if (Build.VERSION.SDK_INT >= 34) {
            android.app.NotificationManager nm =
                (android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            try { can = nm != null && nm.canUseFullScreenIntent(); } catch (Throwable t) { can = false; }
        }
        r.put("granted", can);
        call.resolve(r);
    }

    @PluginMethod
    public void requestFullScreenIntentPermission(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                Intent i = new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT");
                i.setData(Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            }
            call.resolve();
        } catch (Exception e) {
            // Fallback: open app notification settings.
            try {
                openIntent(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
            } catch (Exception ignored) {}
            call.resolve();
        }
    }

    @PluginMethod
    public void openAutoStartSettings(PluginCall call) {
        // Opens the OEM "Auto-start / Auto-launch" manager. These vendor screens
        // control the proprietary app-freeze allow-list (e.g. Infinix/Tecno "Hiber")
        // that defers alarms — Android's normal battery whitelist doesn't cover it.
        java.util.List<ComponentName> candidates = new java.util.ArrayList<>();
        // Transsion (Infinix / Tecno / itel)
        candidates.add(new ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartActivity"));
        candidates.add(new ComponentName("com.transsion.phonemaster", "com.cyin.himgr.autostart.AutoStartManagerActivity"));
        // Xiaomi / MIUI
        candidates.add(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
        // Oppo / ColorOS / Realme
        candidates.add(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"));
        candidates.add(new ComponentName("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"));
        candidates.add(new ComponentName("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"));
        // Vivo
        candidates.add(new ComponentName("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"));
        candidates.add(new ComponentName("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"));
        // Huawei
        candidates.add(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
        candidates.add(new ComponentName("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"));
        // Samsung
        candidates.add(new ComponentName("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"));

        for (ComponentName cn : candidates) {
            Intent i = new Intent();
            i.setComponent(cn);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            // No resolveActivity() check: Android 11+ hides other packages from it.
            try {
                getContext().startActivity(i);
                JSObject r = new JSObject(); r.put("opened", true); call.resolve(r); return;
            } catch (Exception ignored) {}
        }
        // Fallback: this app's App Info page (user can find Auto-launch / Battery there)
        try {
            Intent appInfo = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName()));
            appInfo.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(appInfo);
        } catch (Exception ignored) {}
        JSObject r = new JSObject(); r.put("opened", false); call.resolve(r);
    }

    @PluginMethod public void openDndSettings(PluginCall call) {
        try {
            openIntent(new Intent(android.provider.Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS));
        } catch (Exception e) {
            openIntent(new Intent(android.provider.Settings.ACTION_SOUND_SETTINGS));
        }
        call.resolve();
    }

    @PluginMethod public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            openAppSettings(call);
            return;
        }
        openIntent(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve();
    }

    /** "I prayed" on the lock screen → { ymd, prayer } to open the check-in for (once). */
    @PluginMethod
    public void consumePrayerCheckIn(PluginCall call) {
        String v = "";
        JSObject r = new JSObject();
        int bar = v.indexOf('|');
        if (bar > 0) { r.put("ymd", v.substring(0, bar)); r.put("prayer", v.substring(bar + 1)); }
        call.resolve(r);
    }

    /** "Did you pray?" check-ins as native notifications with Yes / No / Later buttons. */
    @PluginMethod
    public void scheduleCheckIns(PluginCall call) {
        PrayerCheckInReceiver.schedule(getContext(), call.getString("json", "[]"));
        call.resolve();
    }

    /** Answers tapped on check-in notifications since last asked: JSON [{ ymd, p, status }]. */
    @PluginMethod
    public void consumeCheckInAnswers(PluginCall call) {
        JSObject r = new JSObject();
        r.put("json", PrayerCheckInReceiver.consumeAnswers(getContext()));
        call.resolve(r);
    }

    @PluginMethod
    public void getManufacturer(PluginCall call) {
        JSObject r = new JSObject();
        r.put("manufacturer", Build.MANUFACTURER.toLowerCase());
        r.put("model",        Build.MODEL);
        r.put("androidVersion", Build.VERSION.RELEASE);
        try {
            r.put("appVersion", getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), 0).versionName);
        } catch (Exception ignored) { /* our own package is always there */ }
        call.resolve(r);
    }

    @PluginMethod
    public void minimizeApp(PluginCall call) {
        try { getActivity().moveTaskToBack(true); } catch (Exception ignored) {}
        call.resolve();
    }

    // ── Alarm dismissal signal (daily win-condition + task auto-complete) ──
    @PluginMethod
    public void getAlarmDismissData(PluginCall call) {
        SharedPreferences p = getContext()
            .getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        // Snapshot the day and its IDs from the same preference revision.
        java.util.Map<String, ?> snapshot = p.getAll();
        JSArray ids = new JSArray();
        Object stored = snapshot.get("alarm_dismiss_commitments");
        if (stored instanceof java.util.Set<?>) {
            for (Object id : (java.util.Set<?>) stored) ids.put(Long.parseLong((String) id));
        }
        JSObject r = new JSObject();
        r.put("ymd", snapshot.containsKey("alarm_last_dismiss_ymd") ? snapshot.get("alarm_last_dismiss_ymd") : "");
        r.put("commitmentIds", ids);
        JSArray completed = new JSArray();
        Object storedCompleted = snapshot.get("alarm_completed_once");
        if (storedCompleted instanceof java.util.Set<?>) {
            for (Object id : (java.util.Set<?>) storedCompleted) completed.put(Integer.parseInt((String) id));
        }
        r.put("completedAlarmIds", completed);
        call.resolve(r);
    }

    @PluginMethod
    public void clearAlarmPendingTasks(PluginCall call) {
        getContext().getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().remove("alarm_pending_tasks").apply();
        call.resolve();
    }

    /**
     * Google Play In-App Review card. The API never says whether a review was left;
     * if the flow returns almost at once, Play did not show the card (shown recently,
     * or the app was not installed from Play), so JS can open the store page instead.
     */
    @PluginMethod
    public void requestReview(PluginCall call) {
        android.app.Activity act = getActivity();
        if (act == null) { JSObject r = new JSObject(); r.put("shown", false); call.resolve(r); return; }
        com.google.android.play.core.review.ReviewManager manager =
            com.google.android.play.core.review.ReviewManagerFactory.create(act);
        manager.requestReviewFlow().addOnCompleteListener(task -> {
            if (!task.isSuccessful()) {
                JSObject r = new JSObject(); r.put("shown", false); call.resolve(r); return;
            }
            long start = System.currentTimeMillis();
            manager.launchReviewFlow(act, task.getResult()).addOnCompleteListener(done -> {
                JSObject r = new JSObject();
                r.put("shown", System.currentTimeMillis() - start > 1500);
                call.resolve(r);
            });
        });
    }

    /** Opens this app's Google Play page (fallback when the review card can't show). */
    @PluginMethod
    public void openPlayStore(PluginCall call) {
        String pkg = getContext().getPackageName();
        try {
            // Force Google Play specifically. Without setPackage, market:// on
            // Transsion/Infinix (and some other OEMs) opens their own app store.
            getContext().startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("market://details?id=" + pkg))
                .setPackage("com.android.vending")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (Exception e) {
            // Google Play app not installed — open its web page instead.
            getContext().startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://play.google.com/store/apps/details?id=" + pkg))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }
}
