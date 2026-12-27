package com.quranandazan.app;

import androidx.activity.ComponentActivity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;


public class AlarmRingActivity extends ComponentActivity {

    private int     alarmId;
    private boolean isAdhan;
    private String  alarmTask, alarmSound, mission;
    private int     autoDismissSecs;
    private boolean snoozeEnabled;
    private int     snoozeDurationMins, snoozeLimit, snoozeCount;

    private boolean missionComplete;

    private MediaPlayer ownPlayer;
    private int prevVolume = -1; // alarm volume before this screen maxed it

    private TextView progressView, clockView;
    private Button   dismissBtn;
    private Handler  clockHandler;
    private Runnable clockTick;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Edge-to-edge on every version, without the window colour setters
        // Android 15 deprecated; NativeScreenInsets pads the content.
        androidx.activity.EdgeToEdge.enable(this,
            androidx.activity.SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            androidx.activity.SystemBarStyle.dark(android.graphics.Color.TRANSPARENT));
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                // The Stop / Dismiss button owns dismissal; consume hardware and gesture Back.
            }
        });
        // While this screen is open, the hardware volume rocker controls the alarm
        // stream (so the adhan / alarm can be turned up or down live).
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        loadConfig();
        showWhenLocked();
        buildUI();
        maybeStartSound();
        if (isAdhan) watchAdhanStop();
    }

    // singleTop: a second alarm reuses this screen, so rebuild it for that alarm.
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getIntExtra("alarmId", alarmId) == alarmId) return;
        setIntent(intent);
        recreate();
    }

    // Close the adhan screen whenever the adhan stops by ANY route — side button,
    // notification Stop, floating bar, or the recitation simply finishing.
    private android.content.BroadcastReceiver adhanStopReceiver;
    private void watchAdhanStop() {
        adhanStopReceiver = new android.content.BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
                if (!isFinishing() && getIntent().getIntExtra("alarmId", alarmId) == alarmId) finish();
            }
        };
        try {
            androidx.core.content.ContextCompat.registerReceiver(this, adhanStopReceiver,
                new android.content.IntentFilter(AlarmRingService.ACTION_ADHAN_STOPPED),
                androidx.core.content.ContextCompat.RECEIVER_NOT_EXPORTED);
        } catch (Exception e) { adhanStopReceiver = null; }
        // Opened from a stale notification after the adhan already ended → close.
        new Handler(getMainLooper()).postDelayed(() -> {
            if (!isFinishing() && !AlarmRingService.isRinging) finish();
        }, 1500);
    }

    @Override
    public boolean onKeyDown(int keyCode, android.view.KeyEvent event) {
        // Any volume key silences the adhan (power is handled by AlarmRingService).
        if (isAdhan && (keyCode == android.view.KeyEvent.KEYCODE_VOLUME_UP
                || keyCode == android.view.KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == android.view.KeyEvent.KEYCODE_VOLUME_MUTE)) {
            stopAlarmAndFinish();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private void maybeStartSound() {
        // The adhan is played only by AlarmRingService; never start a second,
        // looping copy here if this screen outlives it.
        if (isAdhan) return;
        new Handler(getMainLooper()).postDelayed(() -> {
            if (isFinishing() || AlarmRingService.isRinging || ownPlayer != null) return;
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    prevVolume = am.getStreamVolume(AudioManager.STREAM_ALARM);
                    am.setStreamVolume(AudioManager.STREAM_ALARM,
                        am.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0);
                }
            } catch (Exception ignored) {}
            ownPlayer = buildPlayer(alarmSound);
            if (ownPlayer != null) {
                try { ownPlayer.setLooping(true); ownPlayer.start(); } catch (Exception ignored) {}
            }
        }, 1200);
    }

    private MediaPlayer buildPlayer(String sound) {
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (String ext : new String[]{"mp3", "wav", "ogg", "m4a"}) {
            try {
                AssetFileDescriptor afd = getAssets().openFd("public/sounds/" + sound + "." + ext);
                MediaPlayer mp = new MediaPlayer();
                mp.setAudioAttributes(attrs);
                mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
                afd.close(); mp.prepare(); return mp;
            } catch (Exception ignored) {}
        }
        try {
            int resId = getResources().getIdentifier(sound, "raw", getPackageName());
            if (resId != 0) {
                MediaPlayer mp = new MediaPlayer();
                mp.setAudioAttributes(attrs);
                mp.setDataSource(this, Uri.parse("android.resource://" + getPackageName() + "/" + resId));
                mp.prepare(); return mp;
            }
        } catch (Exception ignored) {}
        try {
            Uri sys = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (sys == null) sys = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            MediaPlayer mp = new MediaPlayer();
            mp.setAudioAttributes(attrs);
            mp.setDataSource(this, sys); mp.prepare(); return mp;
        } catch (Exception ignored) {}
        return null;
    }

    private void releaseOwnSound() {
        if (ownPlayer != null) {
            try { ownPlayer.stop(); } catch (Exception ignored) {}
            try { ownPlayer.release(); } catch (Exception ignored) {}
            ownPlayer = null;
        }
        if (prevVolume >= 0) {
            try {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM, prevVolume, 0);
            } catch (Exception ignored) {}
            prevVolume = -1;
        }
    }

    private void showWhenLocked() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
            // The adhan's STOP screen sits over the lock screen without asking the
            // user to unlock; mission alarms still request it.
            KeyguardManager km = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
            if (km != null && !isAdhan) km.requestDismissKeyguard(this, null);
        } else {
            getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED |
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON   |
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON   |
                (isAdhan ? 0 : WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD));
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private boolean ar;
    private String T(String en, String arText) { return ar ? arText : en; }
    private String N(Object n) { return UiText.num(ar, n); }

    private void loadConfig() {
        ar = UiText.isAr(this);
        alarmId    = getIntent().getIntExtra("alarmId", 8001);
        // Prayer adhan alarms live in a dedicated id band (5100000-5110000). The
        // adhan is a call to prayer, not a Discipline "mission" — there is nothing
        // to solve, so it always gets a big, always-enabled STOP button.
        isAdhan    = alarmId >= 5100000 && alarmId < 5110000;
        alarmTask  = getIntent().getStringExtra("alarmTask");
        alarmSound = getIntent().getStringExtra("alarmSound");
        if (alarmTask  == null || alarmTask.isEmpty())  alarmTask  = "Alarm";
        if (alarmSound == null || alarmSound.isEmpty()) alarmSound = "awakening";

        SharedPreferences p = getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        mission        = p.getString("alarm_mission_" + alarmId, "dismiss_no_mission");
        autoDismissSecs= p.getInt("alarm_mauto_" + alarmId, 0);
        if (autoDismissSecs <= 0) autoDismissSecs = 60; // 0 could never be dismissed
        snoozeEnabled  = p.getBoolean("alarm_snz_en_"  + alarmId, true);
        snoozeDurationMins = Math.max(1, p.getInt("alarm_snz_dur_" + alarmId, 5));
        snoozeLimit    = p.getInt("alarm_snz_lim_"   + alarmId, 0);
        snoozeCount    = p.getInt("alarm_snz_count_" + alarmId, 0);
        if (mission == null) mission = "dismiss_no_mission";
    }

    // ─────────────────────────────────────────────────────────────────────────────
    //  UI — completely fixed, no scrolling
    //  Structure:
    //    root (LinearLayout vertical, MATCH_PARENT x MATCH_PARENT)
    //      header  (WRAP_CONTENT) — clock + date + task
    //      spacer  (weight=1)
    //      card    (WRAP_CONTENT) — mission
    //      spacer  (weight=1)
    //      buttons (WRAP_CONTENT) — dismiss + snooze
    // ─────────────────────────────────────────────────────────────────────────────
    private void buildUI() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        GradientDrawable bg = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{ 0xFF0B0B1A, 0xFF111028, 0xFF080815 });
        root.setBackground(bg);
        root.setPadding(dp(20), dp(32), dp(20), dp(20));

        // ── Header ───────────────────────────────────────────────────────────
        buildHeader(root);

        // ── Spacer ───────────────────────────────────────────────────────────
        root.addView(spacer());

        // ── Mission card ─────────────────────────────────────────────────────
        LinearLayout card = makeCard();
        buildMissionArea(card);
        root.addView(card, mlp());

        // ── Spacer ───────────────────────────────────────────────────────────
        root.addView(spacer());

        // ── Dismiss button ───────────────────────────────────────────────────
        dismissBtn = new Button(this);
        dismissBtn.setTextSize(16);
        dismissBtn.setTypeface(null, Typeface.BOLD);
        dismissBtn.setLetterSpacing(0.06f);
        dismissBtn.setStateListAnimator(null);
        dismissBtn.setPadding(dp(24), dp(16), dp(24), dp(16));
        dismissBtn.setOnClickListener(v -> {
            if (isAdhan) { stopAlarmAndFinish(); return; }
            if (missionComplete) stopAlarmAndFinish();
        });
        root.addView(dismissBtn, mlp());
        refreshDismissBtn();

        // ── Snooze button ────────────────────────────────────────────────────
        // No snooze for the adhan — it is a call to prayer, not a wake alarm.
        if (!isAdhan && snoozeEnabled && (snoozeLimit == 0 || snoozeCount < snoozeLimit)) {
            Button snooze = new Button(this);
            int left = snoozeLimit == 0 ? -1 : (snoozeLimit - snoozeCount);
            snooze.setText(T("Snooze " + snoozeDurationMins + " min", "غفوة " + N(snoozeDurationMins) + " د")
                + (left >= 0 ? T("  (" + left + " left)", "  (متبقٍ " + N(left) + ")") : ""));
            snooze.setTextColor(0xFF8888AA); snooze.setTextSize(13);
            snooze.setTypeface(null, Typeface.NORMAL);
            snooze.setStateListAnimator(null);
            snooze.setBackground(transparent());
            snooze.setPadding(dp(24), dp(10), dp(24), dp(10));
            LinearLayout.LayoutParams slp = mlp(); slp.setMargins(0, dp(2), 0, 0);
            snooze.setOnClickListener(v -> doSnooze());
            root.addView(snooze, slp);
        }

        // Scrollable wrapper: with fillViewport the weighted spacers lay out exactly
        // as before in portrait, while in landscape / small screens the content can
        // scroll so the Stop / Dismiss controls are always reachable (the activity
        // is no longer portrait-locked).
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(0xFF0B0B1A);
        scroll.addView(root, new android.widget.FrameLayout.LayoutParams(
            android.view.ViewGroup.LayoutParams.MATCH_PARENT,
            android.view.ViewGroup.LayoutParams.MATCH_PARENT));
        NativeScreenInsets.apply(scroll);
        // Tablets / landscape: keep the controls in a centred column instead of
        // stretching them across the whole screen.
        scroll.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, oR, ob) -> {
            int side = dp(20) + Math.max(0, (r - l - v.getPaddingLeft() - v.getPaddingRight() - dp(560)) / 2);
            if (root.getPaddingLeft() != side)
                v.post(() -> root.setPadding(side, root.getPaddingTop(), side, root.getPaddingBottom()));
        });
        setContentView(scroll);
        startClock();

        if ("dismiss_auto_dismiss".equals(mission)) {
            // A closed screen must not end whichever alarm rang (or was snoozed) next.
            progressView.postDelayed(() -> { if (!isFinishing() && !isDestroyed()) completeMission(); },
                autoDismissSecs * 1000L);
        }
    }

    private void buildHeader(LinearLayout root) {
        // Clock
        clockView = new TextView(this);
        clockView.setTextSize(52); clockView.setTextColor(0xFFFFFFFF);
        clockView.setTypeface(null, Typeface.BOLD);
        clockView.setGravity(Gravity.CENTER);
        root.addView(clockView, mlp());

        // Date
        TextView dateV = new TextView(this);
        dateV.setText(new java.text.SimpleDateFormat("EEEE, MMM d",
            ar ? new java.util.Locale("ar") : java.util.Locale.getDefault()).format(new java.util.Date()));
        dateV.setTextSize(12); dateV.setTextColor(0xFF5E5E88);
        dateV.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dlp = mlp(); dlp.setMargins(0, dp(2), 0, 0);
        root.addView(dateV, dlp);

        // Divider
        android.view.View div = new android.view.View(this);
        div.setBackgroundColor(0x22FFFFFF);
        LinearLayout.LayoutParams divlp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, dp(1));
        divlp.setMargins(dp(40), dp(12), dp(40), dp(10));
        root.addView(div, divlp);

        // Task name  ⏰  name
        TextView taskV = new TextView(this);
        taskV.setText((isAdhan ? "🕌  " : "⏰  ") + alarmTask);
        taskV.setTextSize(18); taskV.setTextColor(0xFFFFD580);
        taskV.setTypeface(null, Typeface.BOLD);
        taskV.setGravity(Gravity.CENTER);
        root.addView(taskV, mlp());
    }

    private void buildMissionArea(LinearLayout card) {
        progressView = new TextView(this);
        progressView.setTextColor(0xFFFFD580); progressView.setTextSize(13);
        progressView.setGravity(Gravity.CENTER);
        progressView.setTypeface(null, Typeface.BOLD);

        // Adhan: no countdown — just a clear "playing" line. The big STOP button
        // below is enabled immediately so one tap silences the adhan.
        if (isAdhan) {
            missionComplete = true;
            missionLabel(card, "🕌", T("ADHAN", "الأذان"));
            progressView.setText(T("Adhan is playing — tap STOP or press any side button", "الأذان يُرفع — اضغط إيقاف أو أي زر جانبي"));
            card.addView(progressView, mlpM(0, dp(6), 0, 0));
            return;
        }

        // This app only schedules plain alarms: either "dismiss_no_mission" (tap
        // to stop) or "dismiss_auto_dismiss" (closes itself). Anything else that an
        // older version saved is treated as a plain alarm.
        missionComplete = !"dismiss_auto_dismiss".equals(mission);
        missionLabel(card, "🔔", missionComplete ? T("ALARM", "المنبه") : T("AUTO DISMISS", "إغلاق تلقائي"));
        progressView.setText(missionComplete
            ? T("Tap DISMISS to stop the alarm", "اضغط إغلاق لإيقاف المنبه")
            : T("⏱  Auto-dismissing in " + autoDismissSecs + "s…", "⏱  إغلاق تلقائي خلال " + N(autoDismissSecs) + " ث…"));
        card.addView(progressView, mlpM(0, dp(6), 0, 0));
    }

    private void missionLabel(LinearLayout card, String icon, String label) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER);
        TextView iv = new TextView(this); iv.setText(icon); iv.setTextSize(16); iv.setPadding(0,0,dp(8),0);
        TextView lv = new TextView(this); lv.setText(label); lv.setTextSize(10);
        lv.setTextColor(0xFF7777AA); lv.setTypeface(null, Typeface.BOLD); lv.setLetterSpacing(0.18f);
        row.addView(iv); row.addView(lv);
        card.addView(row, mlpM(0, 0, 0, dp(10)));
    }

    private void completeMission() {
        missionComplete = true;
        if (progressView != null) progressView.setText(T("✓  Done", "✓  تم"));
        refreshDismissBtn();
        stopAlarmAndFinish();
    }

    private void refreshDismissBtn() {
        if (dismissBtn == null) return;
        if (isAdhan) {
            dismissBtn.setText(T("🔕  STOP ADHAN", "🔕  إيقاف الأذان"));
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.RECTANGLE); g.setColor(0xFFE24B4A);
            g.setCornerRadius(dp(14)); g.setStroke(0, 0);
            dismissBtn.setBackground(g); dismissBtn.setTextColor(0xFFFFFFFF);
            dismissBtn.setTextSize(18);
            return;
        }
        if (missionComplete) {
            dismissBtn.setText(T("✓  DISMISS ALARM", "✓  إغلاق المنبه"));
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.RECTANGLE); g.setColor(0xFF2ECC71);
            g.setCornerRadius(dp(14)); g.setStroke(0, 0);
            dismissBtn.setBackground(g); dismissBtn.setTextColor(0xFFFFFFFF);
        } else {
            dismissBtn.setText(T("Closes automatically", "يُغلق تلقائياً"));
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.RECTANGLE); g.setColor(0xFF1A1A2E);
            g.setCornerRadius(dp(14)); g.setStroke(1, 0x33FFFFFF);
            dismissBtn.setBackground(g); dismissBtn.setTextColor(0xFF444466);
        }
    }

    private void startClock() {
        clockHandler = new Handler(Looper.getMainLooper());
        clockTick = new Runnable() {
            @Override public void run() {
                if (clockView != null && !isFinishing()) {
                    clockView.setText(new java.text.SimpleDateFormat("hh:mm a",
                        java.util.Locale.getDefault()).format(new java.util.Date()));
                    clockHandler.postDelayed(this, 10_000);
                }
            }
        };
        clockTick.run();
    }

    private LinearLayout makeCard() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(16), dp(16), dp(16), dp(16));
        GradientDrawable cb = new GradientDrawable();
        cb.setColor(0xFF131326); cb.setCornerRadius(dp(18)); cb.setStroke(1, 0x33FFFFFF);
        card.setBackground(cb);
        return card;
    }

    private void doSnooze() {
        long at = System.currentTimeMillis() + snoozeDurationMins * 60_000L;
        if (!AlarmReceiver.scheduleSnooze(this, alarmId, at)) {
            android.widget.Toast.makeText(this, "Cannot snooze. Check exact alarm permission.",
                android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        snoozeCount++;
        this.getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().putInt("alarm_snz_count_" + alarmId, snoozeCount).apply();
        releaseOwnSound();
        stopRingService();
        finish();
    }

    private void stopAlarmAndFinish() {
        releaseOwnSound();
        stopRingService();
        AlarmReceiver.cancelSnooze(this, alarmId);
        AlarmReceiver.cancelNotification(this, alarmId);
        // Stopping the adhan is not a completed alarm mission — don't credit the
        // daily alarm win (matches the notification Stop / side-button paths).
        if (!isAdhan) AlarmReceiver.recordDismissal(this, alarmId);
        getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().putInt("alarm_snz_count_" + alarmId, 0).apply();
        // Adhan: just silence and close — don't force the app open.
        if (!isAdhan) {
            Intent main = new Intent(this, MainActivity.class);
            main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            main.putExtra("alarmDismissed", true);
            // Adhkar reminder band (5400001 morning, 5400002 evening): open the
            // adhkar screen so the user reads them right after the spoken reminder.
            if (alarmId == 5400001) main.putExtra("openAdhkar", "morning");
            else if (alarmId == 5400002) main.putExtra("openAdhkar", "evening");
            try { startActivity(main); } catch (Exception ignored) {}
        }
        finish();
    }

    private void stopRingService() {
        Intent s = new Intent(this, AlarmRingService.class); s.setAction("STOP");
        try { startService(s); } catch (Exception ignored) {}
    }




    @Override protected void onDestroy() {
        if (adhanStopReceiver != null) {
            try { unregisterReceiver(adhanStopReceiver); } catch (Exception ignored) {}
            adhanStopReceiver = null;
        }
        releaseOwnSound();
        if (clockHandler != null && clockTick != null) clockHandler.removeCallbacks(clockTick);
        super.onDestroy();
    }

    // ── Helpers ──────────────────────────────────────────────────────────────────
    private LinearLayout.LayoutParams mlp() {
        return new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    }
    private LinearLayout.LayoutParams mlpM(int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = mlp(); lp.setMargins(l,t,r,b); return lp;
    }
    private android.view.View spacer() {
        android.view.View v = new android.view.View(this);
        v.setLayoutParams(new LinearLayout.LayoutParams(0, 0, 1f));
        return v;
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private GradientDrawable transparent() {
        GradientDrawable g = new GradientDrawable(); g.setColor(0x00000000); return g;
    }

}
