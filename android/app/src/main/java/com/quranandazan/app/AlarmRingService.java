package com.quranandazan.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.AssetFileDescriptor;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Foreground service that actually RINGS the alarm — loud, looping, vibrating —
 * even when the app is closed or the phone is asleep.
 *
 * Sound priority:
 *   1. assets/public/sounds/<name>.mp3  (Capacitor web assets — the user's chosen sound)
 *   2. assets/public/sounds/<name>.wav
 *   3. assets/public/sounds/<name>.ogg
 *   4. res/raw/<name>                   (bundled raw resource, if any)
 *   5. System default alarm ringtone    (last resort)
 *
 * AlarmReceiver starts this service. It plays sound until dismissed via the
 * AlarmRingActivity "DISMISS" button (which calls stopAlarm through the plugin)
 * or the "STOP" notification action.
 */
public class AlarmRingService extends Service {

    public static final String CHANNEL_ID = "AlarmRingServiceChannel4";
    public static boolean isRinging = false;
    /** Id of the alarm now ringing, or -1. Cancelling another alarm must not stop this one. */
    static volatile int ringingId = -1;

    /** Sent (package-local) when the adhan stops, so AlarmRingActivity can close. */
    public static final String ACTION_ADHAN_STOPPED = "com.quranandazan.app.ADHAN_STOPPED";
    // Not a public SDK constant, but sent by AudioService on every stream change.
    private static final String VOLUME_CHANGED_ACTION = "android.media.VOLUME_CHANGED_ACTION";
    // Our own full-screen STOP window turns the screen on right after the adhan
    // starts — that SCREEN_ON must not count as the user pressing power.
    private static final long SCREEN_ON_GRACE_MS = 6000;
    // We force STREAM_ALARM to max at start; its VOLUME_CHANGED broadcast can
    // arrive late, so ignore volume changes for the first moments.
    private static final long VOLUME_GRACE_MS = 2000;

    private MediaPlayer    player;
    // Alarm-stream volume from before we forced it to max; put back when the
    // ringing stops (-1 = nothing to restore). Also kept in prefs so a restart
    // of the process mid-ring can still restore it.
    private int            savedAlarmVolume = -1;
    private static final String PREF_PREV_ALARM_VOLUME = "alarm_prev_stream_volume";
    private Vibrator       vibrator;
    // The wake alarm an adhan cut off, rung again once the adhan ends.
    private Intent         current, interrupted;
    // Id of the alarm currently ringing — used to read its saved vibration toggle.
    private int            ringAlarmId = -1;
    private PowerManager.WakeLock wakeLock;
    // Active while an alarm with a one-shot sound rings. For the adhan it is a
    // remote-volume session, so ANY volume key press reaches us and stops it.
    private android.media.session.MediaSession adhanSession;

    // ── Adhan "press any side button to silence" ─────────────────────────
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private boolean adhanActive = false;
    private long    adhanStartedAt = 0L;
    private BroadcastReceiver adhanKeyReceiver;
    // Keeps the screen from timing out while the adhan plays, so a SCREEN_OFF
    // can only mean the power button was pressed.
    private PowerManager.WakeLock screenLock;
    private android.view.View adhanBubble;

    // ── Voice alarm (native TTS) ──────────────────────────────────────────
    // The WebView has no speechSynthesis, so voice alarms are spoken HERE with
    // Android's TextToSpeech — works app-closed, screen locked, repeating every
    // 10 s until the alarm is dismissed.
    private android.speech.tts.TextToSpeech tts;
    private boolean ttsReady = false;
    private String  voiceMessage = null;
    private final android.os.Handler voiceHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable voiceLoop = new Runnable() {
        @Override public void run() {
            if (!isRinging || voiceMessage == null) return;
            speakVoiceMessage();
            voiceHandler.postDelayed(this, 10_000);
        }
    };

    private void speakVoiceMessage() {
        try {
            if (tts != null && ttsReady && voiceMessage != null) {
                tts.speak(voiceMessage, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "d360ring");
            }
        } catch (Exception ignored) {}
    }

    private void startVoice(String msg) {
        voiceMessage = msg;
        try {
            tts = new android.speech.tts.TextToSpeech(getApplicationContext(), status -> {
                ttsReady = status == android.speech.tts.TextToSpeech.SUCCESS;
                if (ttsReady) {
                    try {
                        tts.setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build());
                        tts.setLanguage(java.util.Locale.getDefault());
                    } catch (Exception ignored) {}
                    // First utterance as soon as the engine is up, then every 10 s.
                    voiceHandler.removeCallbacks(voiceLoop);
                    voiceHandler.post(voiceLoop);
                }
            });
        } catch (Exception ignored) {}
    }

    private void stopVoice() {
        voiceHandler.removeCallbacks(voiceLoop);
        voiceMessage = null;
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Exception ignored) {}
        tts = null;
        ttsReady = false;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "STOP".equals(intent.getAction())) {
            // This STOP can be the first delivery after AlarmReceiver used
            // startForegroundService(), so promote before returning — otherwise
            // Android kills the app with ForegroundServiceDidNotStartInTimeException.
            try {
                createChannel();
                Notification quiet = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_icon)
                    .setContentTitle("Quran & Azan")
                    .setPriority(NotificationCompat.PRIORITY_MIN)
                    .build();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    startForeground(8001, quiet,
                        android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
                } else {
                    startForeground(8001, quiet);
                }
            } catch (Exception ignored) {}
            interrupted = null;
            stopRinging();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        // A restart by Android without an intent names no alarm: ringing here would
        // be a phantom "Alarm" at a random time.
        if (intent == null) { stopSelf(); return START_NOT_STICKY; }

        int    alarmId = intent.getIntExtra("alarmId", 8001);
        String task    = intent.getStringExtra("task");
        String sound   = intent.getStringExtra("sound");
        if (task  == null || task.isEmpty())  task  = "Alarm";
        if (sound == null || sound.isEmpty()) sound = "awakening";

        createChannel();

        // Prayer adhan alarms live in a dedicated id band (AZAN_BASE 5100001-5100015,
        // plus the 5109999 test id). The adhan is a call to prayer, not a Discipline
        // "mission": it must play reliably but must NOT take over the screen. So for
        // the adhan we skip the overlay + full-screen entirely and deliver it as a
        // heads-up notification with a one-tap Stop (audio still plays via the
        // foreground service below).
        boolean isAdhan = alarmId >= 5100000 && alarmId < 5110000;

        // ── Full-screen intent → AlarmRingActivity (fallback lock-screen UI) ─
        Intent fsIntent = new Intent(this, AlarmRingActivity.class);
        fsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK |
                          Intent.FLAG_ACTIVITY_CLEAR_TOP |
                          Intent.FLAG_ACTIVITY_SINGLE_TOP);
        fsIntent.putExtra("alarmId",    alarmId);
        fsIntent.putExtra("alarmTask",  task);
        fsIntent.putExtra("alarmSound", sound);
        PendingIntent fsPi = PendingIntent.getActivity(this, alarmId, fsIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        NotificationCompat.Builder nb = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(this))
            .setColor(0xFF059B52)
            .setContentTitle((isAdhan ? "🕌 " : "⏰ ") + task)
            .setContentText(isAdhan
                ? "Adhan playing — press any side button or tap Stop"
                : "Alarm ringing — tap to open, then Dismiss")
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(fsPi)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        // Full-screen intent for every alarm, adhan included. Android only launches
        // it (the STOP window over the lock screen) when the phone is locked or
        // asleep; while the phone is in use it is shown as a heads-up instead, so
        // the adhan still never takes over a screen the user is using. Without it,
        // phones with heads-up disabled (common on Transsion/Infinix) or with
        // notifications blocked gave no way to stop the adhan outside the app.
        nb.setFullScreenIntent(fsPi, true);
        if (isAdhan) {
            // One-tap Stop in the notification shade — the guaranteed way to silence
            // the adhan regardless of overlay / full-screen-intent availability.
            Intent stopIntent = new Intent(this, AlarmStopReceiver.class);
            stopIntent.setAction(AlarmStopReceiver.ACTION_STOP);
            PendingIntent stopPi = PendingIntent.getBroadcast(
                this, alarmId + 700000, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            nb.addAction(android.R.drawable.ic_menu_close_clear_cancel, "Stop", stopPi);
        }
        Notification n = nb.build();

        // Start as foreground so the OS won't kill it
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(alarmId > 0 ? alarmId : 8001, n,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(alarmId > 0 ? alarmId : 8001, n);
            }
        } catch (RuntimeException e) {
            android.util.Log.w("AlarmRingService", "Foreground promotion denied", e);
            AlarmReceiver.adhanNotPlayed(this, alarmId, task, "blocked");
            stopRinging();
            stopSelf();
            return START_NOT_STICKY;
        }

        // "Follow silent mode" (off by default): when the user turned it on and the
        // phone is on silent / vibrate / Do Not Disturb, skip the adhan entirely.
        // Checked after startForeground so the OS start-in-time rule is still met.
        if (isAdhan && adhanSilencedByPhone()) {
            // A wake alarm already ringing must go on.
            if (isRinging && current != null) return onStartCommand(current, 0, startId);
            try { stopForeground(true); } catch (Exception ignored) {}
            stopSelf();
            return START_NOT_STICKY;
        }

        // Clear any previous ring BEFORE taking the wake lock: stopRinging() releases
        // it, which let an idle phone fall asleep before the sound started.
        interrupted = isAdhan && isRinging && !(ringingId >= 5100000 && ringingId < 5110000) ? current : null;
        current = intent;
        stopRinging();
        ringingId = alarmId;

        // Foreground is now established. The slower, failure-prone work (starting
        // another service, acquiring a wake lock, raising the overlay window) runs
        // AFTER startForeground so promotion always lands inside the OS time window —
        // otherwise strict OEMs / Android 14+ throw
        // ForegroundServiceDidNotStartInTimeException and the app crashes.
        AlarmGuardService.start(getApplicationContext());
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(
                    PowerManager.PARTIAL_WAKE_LOCK | PowerManager.ACQUIRE_CAUSES_WAKEUP,
                    "commit:alarmRing");
                wakeLock.acquire(10 * 60 * 1000L); // max 10 min
            }
        } catch (Exception ignored) {}

        ringAlarmId = alarmId;
        startRinging(sound, isAdhan);
        if (isAdhan) AlarmReceiver.logAdhan(this, alarmId, task, player != null ? "played" : "nosound");

        if (isAdhan) {
            startAdhanHardwareStop();
            maybeShowAdhanBubble(task);
        }

        // ── Voice alarm: speak the saved message over a quieted ringtone ──
        try {
            String vmsg = getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                .getString("alarm_voice_" + alarmId, "");
            if (vmsg != null && !vmsg.trim().isEmpty()) {
                // Duck the ringtone so the spoken message is clearly heard.
                try { if (player != null) player.setVolume(0.25f, 0.25f); } catch (Exception ignored) {}
                startVoice(vmsg.trim());
            }
        } catch (Exception ignored) {}

        // ALWAYS try to launch AlarmRingActivity, the full-screen dismiss UI.
        // startActivity() from a Service is blocked on Android 10+, but the full-screen
        // intent on the notification (setFullScreenIntent above) bypasses that restriction
        // and is the primary launch path. The direct startActivity() is a best-effort extra.
        // Adhan is never force-opened directly — the full-screen intent decides
        // (STOP window when locked/asleep, heads-up + bubble while in use).
        if (!isAdhan) { try { startActivity(fsIntent); } catch (Exception ignored) {} }
        {
            // Extra attempt via KeyguardManager to dismiss keyguard and wake screen
            try {
                android.app.KeyguardManager km =
                    (android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE);
                if (km != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    // requestDismissKeyguard requires an Activity — post a reminder flag so
                    // AlarmRingActivity dismisses keyguard when it becomes visible.
                    android.content.SharedPreferences p =
                        getSharedPreferences("AlarmData", android.content.Context.MODE_PRIVATE);
                    p.edit().putBoolean("alarm_dismiss_keyguard", true).apply();
                }
            } catch (Exception ignored) {}
        }

        isRinging = true;
        // Killed mid-ring: a wake alarm comes back with its own details, an adhan doesn't restart.
        return isAdhan ? START_NOT_STICKY : START_REDELIVER_INTENT;
    }

    private void startRinging(String soundName, boolean isAdhan) {
        // Vibration first, so it never depends on the sound loading.
        vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator != null && vibrator.hasVibrator() && getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                .getBoolean("alarm_vibrate_" + ringAlarmId, true)) {
            mainHandler.post(vibrateLoop);
        }

        // Adhan/azan tones are a call to prayer, not a wake buzzer: play the
        // recitation ONCE instead of looping it. The alarm screen still closes
        // itself via the auto-dismiss the prayer alarm is scheduled with.
        final boolean playOnce = soundName != null && soundName.toLowerCase().startsWith("azan");
        // The adhan (azan*) is a call to prayer, not a wake buzzer: it is also
        // played once. Treat it as the adhan for volume handling.
        final boolean isAdhanSound = playOnce;

        // ── Volume ────────────────────────────────────────────────
        // Force the ALARM stream to its maximum regardless of the phone's volume
        // slider or silent/vibrate mode. STREAM_ALARM (USAGE_ALARM) is exempt from
        // the ringer's silent mode on virtually all devices, so both the wake alarm
        // and the adhan stay audible even when the phone is on silent or turned
        // right down. The actual loudness is then pinned per-sound via MediaPlayer
        // setVolume below — ~70% for both the wake alarm and the adhan by default —
        // so a low/silent phone can no longer make them quiet.
        // The user's own alarm volume is saved first and put back in stopRinging().
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                android.content.SharedPreferences prefs =
                    getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
                // A value left in prefs means an earlier ring was killed before it
                // could restore: that value, not today's forced max, is the user's.
                int prev = prefs.getInt(PREF_PREV_ALARM_VOLUME, -1);
                savedAlarmVolume = prev >= 0 ? prev : am.getStreamVolume(AudioManager.STREAM_ALARM);
                prefs.edit().putInt(PREF_PREV_ALARM_VOLUME, savedAlarmVolume).apply();
                int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                am.setStreamVolume(AudioManager.STREAM_ALARM, max, 0);
            }
        } catch (Exception ignored) {}

        // ── Resolve the sound URI ─────────────────────────────────
        // Priority 1: Capacitor web assets  (public/sounds/<name>.ext)
        // Priority 2: res/raw resource
        // Priority 3: System alarm default

        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();

        // Try assets folder (mp3, wav, ogg, m4a)
        String[] extensions = {"mp3", "wav", "ogg", "m4a"};
        boolean started = false;

        // If the chosen sound has no bundled file (older saved alarms could pick
        // ringtones whose audio was never shipped, e.g. "the_room"), ring the
        // bundled "awakening" wake sound instead of the generic phone ringtone.
        String[] names = (isAdhan || "awakening".equals(soundName))
            ? new String[]{ soundName } : new String[]{ soundName, "awakening" };

        outer:
        for (String nm : names)
        for (String ext : extensions) {
            String assetPath = "public/sounds/" + nm + "." + ext;
            try (AssetFileDescriptor afd = getAssets().openFd(assetPath)) {
                player = new MediaPlayer();
                player.setAudioAttributes(attrs);
                player.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                player.setLooping(!playOnce);
                player.prepare();
                player.start();
                started = true;
                break outer;
            } catch (Exception e) {
                if (player != null) { try { player.release(); } catch (Exception ignored) {} player = null; }
            }
        }

        // Fallback: res/raw resource
        if (!started) {
            try {
                int resId = getResources().getIdentifier(soundName, "raw", getPackageName());
                if (resId != 0) {
                    Uri rawUri = Uri.parse("android.resource://" + getPackageName() + "/" + resId);
                    player = new MediaPlayer();
                    player.setAudioAttributes(attrs);
                    player.setDataSource(this, rawUri);
                    player.setLooping(!playOnce);
                    player.prepare();
                    player.start();
                    started = true;
                }
            } catch (Exception e) {
                if (player != null) { try { player.release(); } catch (Exception ignored) {} player = null; }
            }
        }

        // Last resort: system alarm ringtone
        if (!started) {
            try {
                Uri sysUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
                if (sysUri == null) sysUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                player = new MediaPlayer();
                player.setAudioAttributes(attrs);
                player.setDataSource(this, sysUri);
                player.setLooping(!playOnce);
                player.prepare();
                player.start();
            } catch (Exception e) {
                try {
                    player = MediaPlayer.create(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
                    if (player != null) { player.setLooping(!playOnce); player.start(); }
                } catch (Exception ignored) {}
            }
        }

        // Adhan plays once: when the recitation finishes on its own, stop the
        // service so its ongoing notification clears immediately instead of sitting
        // silently until the native auto-dismiss window elapses.
        if (playOnce && player != null) {
            // Pin the adhan to the saved adhan volume (0–100, default 70) on top of
            // the maxed alarm stream, so it is audible but not deafening.
            float pct = 0.7f;
            try {
                int saved = getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                    .getInt("adhan_volume_pct", 70);
                pct = Math.max(0f, Math.min(1f, saved / 100f));
            } catch (Exception ignored) {}
            try { player.setVolume(pct, pct); } catch (Exception ignored) {}
            try {
                player.setOnCompletionListener(mp -> {
                    finishAdhan();
                });
            } catch (Exception ignored) {}
        }

        if (player != null && (playOnce || isAdhan)) startVolumeKeySession(isAdhan);

        // Wake-up alarms: pin playback to a fixed, guaranteed-audible level
        // (default 70%) just like the adhan, so a silent / low-volume phone can't
        // make the alarm quiet. The stream was forced to max above, so this is the
        // real loudness. Stored as alarm_volume_pct (0–100) in AlarmData.
        if (!playOnce && player != null) {
            float apct = 0.7f;
            try {
                int saved = getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                    .getInt("alarm_volume_pct", 70);
                apct = Math.max(0.1f, Math.min(1f, saved / 100f));
            } catch (Exception ignored) {}
            try { player.setVolume(apct, apct); } catch (Exception ignored) {}
        }
    }

    /** Buzzes until stopRinging(). Each pass is a fresh vibration: Android cancels a
     *  repeating one for good when the screen turns off or another app buzzes. */
    private final Runnable vibrateLoop = new Runnable() {
        @Override public void run() {
            try {
                // USAGE_ALARM still buzzes on silent and in Do Not Disturb.
                AudioAttributes aa = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
                long[] pattern = {0, 800, 600, 800, 600};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1), aa);
                } else {
                    vibrator.vibrate(pattern, -1, aa);
                }
            } catch (Exception e) {
                android.util.Log.w("AlarmRingService", "Vibration failed", e);
            }
            mainHandler.postDelayed(this, 2800);
        }
    };

    private void stopRinging() {
        mainHandler.removeCallbacks(vibrateLoop);
        try { if (player != null) { player.stop(); player.release(); player = null; } } catch (Exception ignored) {}
        try { if (vibrator != null) { vibrator.cancel(); } } catch (Exception ignored) {}
        try { if (wakeLock != null && wakeLock.isHeld()) { wakeLock.release(); wakeLock = null; } } catch (Exception ignored) {}
        releaseAdhanSession();
        teardownAdhanControls();
        stopVoice();
        // After the volume-key receivers are gone, so this change can't count as
        // the user pressing a volume key.
        restoreAlarmVolume();
        isRinging = false;
        ringingId = -1;
    }

    /** Put STREAM_ALARM back to the level it had before the alarm forced it to max. */
    private void restoreAlarmVolume() {
        if (savedAlarmVolume < 0) return;
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM, savedAlarmVolume, 0);
        } catch (Exception ignored) {}
        savedAlarmVolume = -1;
        try {
            getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                .edit().remove(PREF_PREV_ALARM_VOLUME).apply();
        } catch (Exception ignored) {}
    }

    /** True when the user asked the adhan to follow the phone's silent mode
     *  (adhan_follow_silent, default false) and the phone is on silent, vibrate
     *  or Do Not Disturb. Reading the ringer mode / DND filter needs no permission. */
    private boolean adhanSilencedByPhone() {
        try {
            boolean follow = getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
                .getBoolean("adhan_follow_silent", false);
            if (!follow) return false;
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null && am.getRingerMode() != AudioManager.RINGER_MODE_NORMAL) return true;
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                    && nm.getCurrentInterruptionFilter() > NotificationManager.INTERRUPTION_FILTER_ALL) return true;
        } catch (Exception ignored) {}
        return false;
    }

    /** Active MediaSession so hardware volume keys reach us even with the screen
     *  off or another app in front. For the adhan it uses REMOTE volume, which
     *  hands every key press to onAdjustVolume — we silence the adhan there. Other
     *  one-shot alarms keep local playback so the keys just change STREAM_ALARM. */
    private void startVolumeKeySession(boolean isAdhan) {
        try {
            releaseAdhanSession();
            adhanSession = new android.media.session.MediaSession(this, "qa_adhan");
            if (isAdhan) {
                adhanSession.setPlaybackToRemote(new android.media.VolumeProvider(
                        android.media.VolumeProvider.VOLUME_CONTROL_ABSOLUTE, 15, 10) {
                    @Override public void onAdjustVolume(int direction) { silenceAdhan(); }
                    @Override public void onSetVolumeTo(int volume) { silenceAdhan(); }
                });
            } else {
                adhanSession.setPlaybackToLocal(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build());
            }
            adhanSession.setPlaybackState(new android.media.session.PlaybackState.Builder()
                .setActions(android.media.session.PlaybackState.ACTION_STOP)
                .setState(android.media.session.PlaybackState.STATE_PLAYING, 0, 1f)
                .build());
            adhanSession.setActive(true);
        } catch (Exception ignored) {}
    }

    /** Power button + volume-key fallback for the adhan. SCREEN_OFF = power press
     *  (the screen is held on, so it can't be a timeout); SCREEN_ON after the grace
     *  period = power press while asleep; a stream volume change = a volume key the
     *  MediaSession didn't catch (some OEM ROMs route keys straight to a stream). */
    private void startAdhanHardwareStop() {
        adhanActive = true;
        adhanStartedAt = SystemClock.elapsedRealtime();
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && pm.isInteractive()) holdScreenOn();
        } catch (Exception ignored) {}

        adhanKeyReceiver = new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                if (!adhanActive || i == null || i.getAction() == null) return;
                long since = SystemClock.elapsedRealtime() - adhanStartedAt;
                String a = i.getAction();
                if (Intent.ACTION_SCREEN_OFF.equals(a)) {
                    silenceAdhan();
                } else if (Intent.ACTION_SCREEN_ON.equals(a)) {
                    // Woken by our own STOP window / the notification → keep it on so
                    // it can't time out (which would look like a power press).
                    if (since < SCREEN_ON_GRACE_MS) holdScreenOn(); else silenceAdhan();
                } else if (VOLUME_CHANGED_ACTION.equals(a)) {
                    if (since > VOLUME_GRACE_MS) silenceAdhan();
                }
            }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_SCREEN_OFF);
        f.addAction(Intent.ACTION_SCREEN_ON);
        f.addAction(VOLUME_CHANGED_ACTION);
        try {
            ContextCompat.registerReceiver(this, adhanKeyReceiver, f, ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (Exception e) {
            adhanKeyReceiver = null;
        }
    }

    @SuppressWarnings("deprecation") // SCREEN_DIM_WAKE_LOCK: deprecated but the only service-side keep-awake
    private void holdScreenOn() {
        try {
            if (screenLock != null && screenLock.isHeld()) return;
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm == null) return;
            screenLock = pm.newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK, "quranandazan:adhanScreen");
            screenLock.acquire(10 * 60 * 1000L);
        } catch (Exception ignored) {}
    }

    /** Stop the adhan from a side button / the bubble. Safe to call repeatedly
     *  and from any thread (VolumeProvider callbacks arrive on a binder thread). */
    private void silenceAdhan() {
        mainHandler.post(() -> {
            if (!adhanActive) return;
            stopRinging();
            finishAdhan();
        });
    }

    /** The adhan ended: go back to the wake alarm it interrupted, or close. */
    private void finishAdhan() {
        if (interrupted != null) onStartCommand(interrupted, 0, 0);
        else stopSelf();
    }

    private void teardownAdhanControls() {
        boolean wasActive = adhanActive;
        adhanActive = false;
        if (adhanKeyReceiver != null) {
            try { unregisterReceiver(adhanKeyReceiver); } catch (Exception ignored) {}
            adhanKeyReceiver = null;
        }
        try { if (screenLock != null && screenLock.isHeld()) screenLock.release(); } catch (Exception ignored) {}
        screenLock = null;
        hideAdhanBubble();
        if (wasActive) {
            try {
                sendBroadcast(new Intent(ACTION_ADHAN_STOPPED).setPackage(getPackageName()));
            } catch (Exception ignored) {}
        }
    }

    /** While the phone is unlocked and in use, the full-screen window is shown as a
     *  heads-up only — which many OEMs suppress. A compact floating "Stop" bar
     *  (needs "Display over other apps", already requested for the blocker) gives a
     *  visible way to stop the adhan without taking over the screen. */
    private void maybeShowAdhanBubble(String task) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this)) return;
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            android.app.KeyguardManager km = (android.app.KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            boolean inUse = pm != null && pm.isInteractive() && (km == null || !km.isKeyguardLocked());
            if (!inUse) return; // locked / asleep → the full-screen STOP window covers it
            WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
            if (wm == null) return;

            LinearLayout pill = new LinearLayout(this);
            pill.setOrientation(LinearLayout.HORIZONTAL);
            pill.setGravity(Gravity.CENTER_VERTICAL);
            pill.setPadding(dp(14), dp(8), dp(4), dp(8));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(0xF2062E1B);
            bg.setCornerRadius(dp(18));
            bg.setStroke(dp(1), 0x5534D399);
            pill.setBackground(bg);
            pill.setElevation(dp(8));

            TextView label = new TextView(this);
            label.setText("🕌  " + task);
            label.setTextColor(0xFFFFFFFF);
            label.setTextSize(14);
            label.setTypeface(null, android.graphics.Typeface.BOLD);
            label.setSingleLine(true);
            label.setEllipsize(android.text.TextUtils.TruncateAt.END);
            pill.addView(label, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

            TextView stop = new TextView(this);
            stop.setText("Stop");
            stop.setTextColor(0xFFFFFFFF);
            stop.setTextSize(14);
            stop.setTypeface(null, android.graphics.Typeface.BOLD);
            stop.setPadding(dp(18), dp(8), dp(18), dp(8));
            GradientDrawable sb = new GradientDrawable();
            sb.setColor(0xFFE24B4A);
            sb.setCornerRadius(dp(12));
            stop.setBackground(sb);
            stop.setOnClickListener(v -> silenceAdhan());
            LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            slp.setMargins(dp(8), 0, 0, 0);
            pill.addView(stop, slp);

            // ✕ hides just the bar; the adhan keeps playing.
            TextView hide = new TextView(this);
            hide.setText("✕");
            hide.setTextColor(0x99FFFFFF);
            hide.setTextSize(16);
            hide.setPadding(dp(12), dp(6), dp(12), dp(6));
            hide.setOnClickListener(v -> hideAdhanBubble());
            pill.addView(hide);

            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                getResources().getDisplayMetrics().widthPixels - dp(24),
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                    | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                    | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT);
            lp.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
            lp.y = dp(36);
            wm.addView(pill, lp);
            adhanBubble = pill;
        } catch (Exception ignored) {
            adhanBubble = null;
        }
    }

    private void hideAdhanBubble() {
        if (adhanBubble == null) return;
        try {
            WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE);
            if (wm != null) wm.removeView(adhanBubble);
        } catch (Exception ignored) {}
        adhanBubble = null;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private void releaseAdhanSession() {
        try {
            if (adhanSession != null) {
                adhanSession.setActive(false);
                adhanSession.release();
                adhanSession = null;
            }
        } catch (Exception ignored) {}
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Alarm Ringing", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Active alarm ring");
            ch.enableVibration(false); // we handle vibration ourselves
            ch.setBypassDnd(true);
            ch.setSound(null, null);   // silence — MediaPlayer handles audio
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override
    public void onDestroy() {
        stopRinging();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
