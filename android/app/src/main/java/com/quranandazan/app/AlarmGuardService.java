package com.quranandazan.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Persistent foreground service that keeps the app process alive so aggressive
 * OEM "hibernation" (e.g. Transsion/Infinix "Hiber") can't FREEZE it. On those
 * devices a frozen app has its alarms "proxied" (deferred) and never rings.
 *
 * IMPORTANT (learned the hard way): a foreground service ALONE does NOT stop Hiber.
 * Device logs showed `Hiber/sceneManager: freeze uid: <app>` firing ~20s after the
 * screen locked, even with this FGS running — so the alarm broadcast was delivered
 * ~90s late. Hiber's ONE reliable exception is an app holding an ACTIVE AUDIO
 * SESSION (so background music never dies on screen-off). So this service now plays
 * a continuous *silent* AudioTrack (volume 0, USAGE_MEDIA) the whole time it runs.
 * That keeps the process in the "playing audio" state Hiber refuses to freeze, so
 * AlarmReceiver runs on time and our in-app mission alarm rings at the exact second.
 *
 * Trade-off: a silent audio session has a small battery cost; it only runs while at
 * least one alarm is enabled, and is stopped when none are.
 */
public class AlarmGuardService extends Service {

    public static final String CHANNEL_ID = "AlarmGuardChannel";
    private static final int    NOTIF_ID  = 7301;
    public static boolean isRunning = false;

    private AudioTrack       silentTrack;
    private volatile Thread  feederThread;
    private volatile boolean feeding = false;
    private final android.os.Handler main = new android.os.Handler(android.os.Looper.getMainLooper());
    private final Runnable restartAudio = () -> { stopSilentAudio(); startSilentAudio(); };

    public static void start(Context ctx) {
        if (isRunning) return;
        Intent i = new Intent(ctx, AlarmGuardService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(i);
            else ctx.startService(i);
        } catch (Exception ignored) {}
    }

    public static void stop(Context ctx) {
        Intent i = new Intent(ctx, AlarmGuardService.class);
        i.setAction("STOP");
        try { ctx.startService(i); } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        createChannel();

        // A STOP delivery can be the FIRST onStartCommand this service sees after
        // start() called startForegroundService(), and returning without promoting
        // makes Android kill the app with
        // ForegroundServiceDidNotStartInTimeException. Promote, then stop.
        final boolean stopping = intent != null && "STOP".equals(intent.getAction());
        if (stopping) {
            try {
                Notification quiet = new NotificationCompat.Builder(this, CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_icon)
                    .setContentTitle("Quran & Azan")
                    .setPriority(NotificationCompat.PRIORITY_MIN)
                    .setOngoing(true)
                    .build();
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(NOTIF_ID, quiet,
                        android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                } else {
                    startForeground(NOTIF_ID, quiet);
                }
            } catch (Exception ignored) {}
            isRunning = false;
            stopSilentAudio();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }

        Intent open = new Intent(this, MainActivity.class);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 0, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        // Android requires a visible notification for any foreground service —
        // there's no way to suppress it while keeping the anti-freeze guard
        // alive. Since it has to be there, show a short status line instead
        // of a generic "Alarms armed" message, so it's actually useful to see.
        String[] rule = { "Quran & Azan", "Keeping your adhan alarms on time" };
        Notification n = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(this))
            .setColor(0xFF059B52)
            .setContentTitle(rule[0])
            .setContentText(rule[1])
            .setStyle(new NotificationCompat.BigTextStyle().bigText(rule[1]))
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setOngoing(true)
            .setShowWhen(false)
            .setContentIntent(pi)
            .build();

        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIF_ID, n,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIF_ID, n);
            }
            isRunning = true;
        } catch (Exception e) {
            isRunning = false;
            stopSilentAudio();
            stopSelf();
            return START_NOT_STICKY;
        }

        // The actual anti-freeze mechanism: hold a silent audio session.
        startSilentAudio();
        return START_STICKY;
    }

    /**
     * Plays continuous silence through an AudioTrack (volume 0, USAGE_MEDIA). The
     * active audio session is what Hiber/Doze treat as "media playing" and refuse to
     * freeze. AudioTrack.write() blocks until the buffer drains, so the feeder thread
     * self-paces at the sample rate (~16 KB/s) — negligible CPU, no busy loop.
     */
    private void startSilentAudio() {
        if (feeding) return;
        try {
            final int sampleRate = 8000;
            int minBuf = AudioTrack.getMinBufferSize(
                sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (minBuf <= 0) minBuf = 4096;
            final int bufSize = minBuf;

            silentTrack = new AudioTrack(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build(),
                new AudioFormat.Builder()
                    .setSampleRate(sampleRate)
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build(),
                bufSize, AudioTrack.MODE_STREAM, AudioManager.AUDIO_SESSION_ID_GENERATE);

            try { silentTrack.setVolume(0f); } catch (Exception ignored) {}
            silentTrack.play();

            feeding = true;
            feederThread = new Thread(() -> {
                byte[] silence = new byte[bufSize];
                while (feeding) {
                    try {
                        AudioTrack t = silentTrack;
                        if (t == null) break;
                        int wrote = t.write(silence, 0, silence.length);
                        if (wrote <= 0) break; // error
                    } catch (Exception e) { break; }
                }
                // The track dies when the audio system restarts or the output changes.
                // Without a new one the phone freezes the app and its alarms.
                if (feeding && Thread.currentThread() == feederThread) main.postDelayed(restartAudio, 5_000);
            }, "alarm-guard-silence");
            feederThread.setPriority(Thread.MIN_PRIORITY);
            feederThread.start();
        } catch (Exception e) {
            feeding = false;
            main.postDelayed(restartAudio, 60_000);
        }
    }

    private void stopSilentAudio() {
        feeding = false;
        main.removeCallbacks(restartAudio);
        try { if (feederThread != null) feederThread.interrupt(); } catch (Exception ignored) {}
        feederThread = null;
        try {
            if (silentTrack != null) {
                try { silentTrack.pause(); } catch (Exception ignored) {}
                try { silentTrack.flush(); } catch (Exception ignored) {}
                try { silentTrack.stop(); } catch (Exception ignored) {}
                silentTrack.release();
            }
        } catch (Exception ignored) {}
        silentTrack = null;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID, "Alarm Protection", NotificationManager.IMPORTANCE_MIN);
            ch.setDescription("Keeps alarms reliable on phones that freeze background apps.");
            ch.setShowBadge(false);
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    @Override public void onDestroy() { isRunning = false; stopSilentAudio(); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
