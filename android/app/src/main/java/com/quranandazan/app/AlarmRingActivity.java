package com.quranandazan.app;

import androidx.activity.ComponentActivity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.Random;

public class AlarmRingActivity extends ComponentActivity implements SensorEventListener {

    private int     alarmId;
    private boolean isAdhan;
    private String  alarmTask, alarmSound, mission, difficulty, typingCategory;
    private int     mathNeeded, tapNeeded, shakeNeeded, tasbihNeeded, autoDismissSecs;
    private int     tasbihCount;
    private boolean snoozeEnabled;
    private int     snoozeDurationMins, snoozeLimit, snoozeCount;

    private int     mathSolved, tapCount, shakeCount, curMathAnswer;
    private int     walkStepsNeeded, walkStepsCounted;
    private String  typingPhrase = "";
    private boolean missionComplete;

    private SensorManager sensorManager;
    private long lastShakeTs;
    private MediaPlayer ownPlayer;

    private TextView progressView, clockView;
    private Button   dismissBtn;
    private android.widget.ProgressBar progressBar;
    private Handler  clockHandler;
    private Runnable clockTick;
    private StringBuilder mathInputBuffer = new StringBuilder();
    private TextView mathDisplay;
    private Runnable numPadCheckAction;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new androidx.activity.OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                // The alarm mission owns dismissal; consume hardware and gesture Back.
            }
        });
        // While this screen is open, the hardware volume rocker controls the alarm
        // stream (so the adhan / alarm can be turned up or down live).
        setVolumeControlStream(AudioManager.STREAM_ALARM);
        if (AlarmMissionGate.isShowing()) { finish(); return; }
        loadConfig();
        showWhenLocked();
        buildUI();
        maybeStartSound();
        if (isAdhan) watchAdhanStop();
    }

    // Close the adhan screen whenever the adhan stops by ANY route — side button,
    // notification Stop, floating bar, or the recitation simply finishing.
    private android.content.BroadcastReceiver adhanStopReceiver;
    private void watchAdhanStop() {
        adhanStopReceiver = new android.content.BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) { if (!isFinishing()) finish(); }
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
                if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM,
                    am.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0);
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
        difficulty     = p.getString("alarm_mdiff_"   + alarmId, "medium");
        mathNeeded     = Math.max(1, p.getInt("alarm_mmath_"  + alarmId, 3));
        tapNeeded      = Math.max(1, p.getInt("alarm_mtap_"   + alarmId, 20));
        shakeNeeded    = Math.max(1, p.getInt("alarm_mshake_" + alarmId, 30));
        tasbihNeeded   = Math.max(1, p.getInt("alarm_mtasbih_" + alarmId, 3));
        typingCategory = p.getString("alarm_mtype_" + alarmId, "affirmation");
        autoDismissSecs= p.getInt("alarm_mauto_" + alarmId, 0);
        snoozeEnabled  = p.getBoolean("alarm_snz_en_"  + alarmId, true);
        snoozeDurationMins = Math.max(1, p.getInt("alarm_snz_dur_" + alarmId, 5));
        snoozeLimit    = p.getInt("alarm_snz_lim_"   + alarmId, 0);
        snoozeCount    = p.getInt("alarm_snz_count_" + alarmId, 0);
        walkStepsNeeded = Math.max(1, p.getInt("alarm_mwalk_" + alarmId, 100));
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
        if (Build.VERSION.SDK_INT < 35) {
            // Edge-to-edge below Android 15 too (35+ enforces it); the insets
            // listener above keeps the content clear of the bars.
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            androidx.core.view.WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
            getWindow().setStatusBarColor(android.graphics.Color.TRANSPARENT);
            getWindow().setNavigationBarColor(android.graphics.Color.TRANSPARENT);
        }
        setContentView(scroll);
        startClock();

        if ("dismiss_auto_dismiss".equals(mission) && autoDismissSecs > 0) {
            progressView.postDelayed(this::completeMission, autoDismissSecs * 1000L);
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

        String m = mission == null ? "dismiss_no_mission" : mission;

        // Adhan: no mission, no countdown — just a clear "playing" line. The big
        // STOP button below is enabled immediately so one tap silences the adhan.
        if (isAdhan) {
            missionComplete = true;
            missionLabel(card, "🕌", T("ADHAN", "الأذان"));
            progressView.setText(T("Adhan is playing — tap STOP or press any side button", "الأذان يُرفع — اضغط إيقاف أو أي زر جانبي"));
            card.addView(progressView, mlpM(0, dp(6), 0, 0));
            return;
        }

        if ("dismiss_no_mission".equals(m) || "dismiss_auto_dismiss".equals(m)) {
            missionComplete = !"dismiss_auto_dismiss".equals(m);
            missionLabel(card, "🔔", missionComplete ? T("NO MISSION", "بدون مهمة") : T("AUTO DISMISS", "إغلاق تلقائي"));
            progressView.setText(missionComplete
                ? T("Tap DISMISS to stop the alarm", "اضغط إغلاق لإيقاف المنبه")
                : T("⏱  Auto-dismissing in " + autoDismissSecs + "s…", "⏱  إغلاق تلقائي خلال " + N(autoDismissSecs) + " ث…"));
            card.addView(progressView, mlpM(0, dp(6), 0, 0));
            return;
        }

        if ("dismiss_memory".equals(m)) { buildMemory(card); return; }

        if ("dismiss_tasbih".equals(m)) {
            buildTasbih(card);
            return;
        }

        if ("dismiss_taptap".equals(m)) {
            missionLabel(card, "👆", T("TAP MISSION", "مهمة الضغط"));
            progressView.setText(T("0  /  " + tapNeeded + " taps", N(0) + "  /  " + N(tapNeeded) + " ضغطة"));
            card.addView(progressView, mlpM(0, 0, 0, dp(6)));
            card.addView(makeProgressBar(), mlp());

            FrameLayout circle = new FrameLayout(this);
            GradientDrawable cd = new GradientDrawable();
            cd.setShape(GradientDrawable.OVAL); cd.setColor(0xFFE24B4A);
            circle.setBackground(cd); circle.setClickable(true);
            LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(120), dp(120));
            cp.gravity = Gravity.CENTER_HORIZONTAL; cp.setMargins(0, dp(12), 0, 0);
            TextView tl = new TextView(this);
            tl.setText(T("TAP\n👆", "اضغط\n👆")); tl.setTextSize(18); tl.setTextColor(0xFFFFFFFF);
            tl.setTypeface(null, Typeface.BOLD); tl.setGravity(Gravity.CENTER);
            circle.addView(tl, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            circle.setOnClickListener(v -> {
                if (missionComplete) return;
                tapCount++;
                progressView.setText(T(tapCount + "  /  " + tapNeeded + " taps", N(tapCount) + "  /  " + N(tapNeeded) + " ضغطة"));
                progressBar.setProgress(tapCount * 100 / tapNeeded);
                circle.animate().scaleX(0.88f).scaleY(0.88f).setDuration(55)
                    .withEndAction(() -> circle.animate().scaleX(1f).scaleY(1f).setDuration(55).start()).start();
                if (tapCount >= tapNeeded) completeMission();
            });
            card.addView(circle, cp);
            return;
        }

        if ("dismiss_typing".equals(m)) {
            missionLabel(card, "✍️", T("TYPING MISSION", "مهمة الكتابة"));
            typingPhrase = pickPhrase(typingCategory);

            TextView hint = new TextView(this);
            hint.setText(T("Type this exactly:", "اكتبها كما هي:"));
            hint.setTextColor(0xFF6666AA); hint.setTextSize(11);
            hint.setGravity(Gravity.CENTER);
            card.addView(hint, mlpM(0, 0, 0, dp(6)));

            TextView phrase = new TextView(this);
            phrase.setText(ar ? "«" + typingPhrase + "»" : "\"" + typingPhrase + "\"");
            phrase.setTextColor(0xFFFFD580); phrase.setTextSize(15);
            phrase.setTypeface(null, Typeface.BOLD); phrase.setGravity(Gravity.CENTER);
            phrase.setPadding(dp(10), dp(10), dp(10), dp(10));
            GradientDrawable pb2 = new GradientDrawable();
            pb2.setColor(0x22FFD580); pb2.setCornerRadius(dp(10));
            phrase.setBackground(pb2);
            card.addView(phrase, mlpM(0, 0, 0, dp(12)));

            EditText input = new EditText(this);
            input.setHint(T("Type here…", "اكتب هنا…"));
            input.setTextColor(0xFFFFFFFF); input.setHintTextColor(0xFF444466);
            input.setTextSize(14);
            GradientDrawable ib = new GradientDrawable();
            ib.setColor(0xFF1A1A2E); ib.setCornerRadius(dp(10));
            ib.setStroke(1, 0x33FFFFFF);
            input.setBackground(ib);
            input.setPadding(dp(14), dp(12), dp(14), dp(12));
            input.addTextChangedListener(new SimpleWatcher(s -> {
                if (!missionComplete && s.trim().equalsIgnoreCase(typingPhrase.trim()))
                    completeMission();
            }));
            card.addView(input, mlp());
            progressView.setText(" ");
            card.addView(progressView, mlpM(0, dp(6), 0, 0));
            return;
        }

        if ("dismiss_shake".equals(m)) {
            missionLabel(card, "📳", T("SHAKE MISSION", "مهمة الهز"));
            progressView.setText(T("0  /  " + shakeNeeded + " shakes", N(0) + "  /  " + N(shakeNeeded) + " هزّة"));
            card.addView(progressView, mlpM(0, 0, 0, dp(6)));
            card.addView(makeProgressBar(), mlp());
            TextView sh = new TextView(this);
            sh.setText(T("📱  Shake your phone vigorously", "📱  هُزّ هاتفك بقوة"));
            sh.setTextColor(0xFF8888AA); sh.setTextSize(13); sh.setGravity(Gravity.CENTER);
            card.addView(sh, mlpM(0, dp(14), 0, 0));
            sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager != null) {
                Sensor a = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
                if (a != null) { sensorManager.registerListener(this, a, SensorManager.SENSOR_DELAY_GAME); return; }
            }
            card.removeAllViews();
            buildMath(card);
            return;
        }

        if ("dismiss_walk_steps".equals(m)) {
            missionLabel(card, "🚶", T("WALK MISSION", "مهمة المشي"));
            progressView.setText(T("0  /  " + walkStepsNeeded + " steps", N(0) + "  /  " + N(walkStepsNeeded) + " خطوة"));
            card.addView(progressView, mlpM(0, 0, 0, dp(6)));
            card.addView(makeProgressBar(), mlp());
            TextView wt = new TextView(this);
            wt.setText(T("👟  Walk " + walkStepsNeeded + " steps to dismiss", "👟  امشِ " + N(walkStepsNeeded) + " خطوة لإغلاق المنبه"));
            wt.setTextColor(0xFF8888AA); wt.setTextSize(13); wt.setGravity(Gravity.CENTER);
            card.addView(wt, mlpM(0, dp(14), 0, 0));
            sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
            // Android 10+ delivers no step events without ACTIVITY_RECOGNITION —
            // the walk mission would then be impossible to finish, so fall back
            // to the math mission instead of trapping the user.
            boolean stepPermOk = android.os.Build.VERSION.SDK_INT < 29
                || checkSelfPermission("android.permission.ACTIVITY_RECOGNITION")
                    == android.content.pm.PackageManager.PERMISSION_GRANTED;
            if (sensorManager != null && stepPermOk) {
                Sensor stepSensor = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR);
                if (stepSensor != null) {
                    sensorManager.registerListener(this, stepSensor, SensorManager.SENSOR_DELAY_FASTEST);
                    return;
                }
            }
            buildMath(card);
            return;
        }

        buildMath(card);
    }

    private void buildMemory(LinearLayout card) {
        missionLabel(card, "🧠", T("MEMORY MISSION", "مهمة الذاكرة"));
        final int pairs = "easy".equals(difficulty) || "very_easy".equals(difficulty) ? 4
            : "medium".equals(difficulty) ? 6 : 8;
        java.util.List<Integer> values = new java.util.ArrayList<>();
        for (int i = 1; i <= pairs; i++) { values.add(i); values.add(i); }
        java.util.Collections.shuffle(values);
        progressView.setText("0 / " + pairs);
        card.addView(progressView, mlp());
        final Button[] tiles = new Button[pairs * 2];
        final int[] selected = { -1 }, matched = { 0 };
        final boolean[] waiting = { false };
        for (int row = 0; row < (tiles.length + 3) / 4; row++) {
            LinearLayout line = new LinearLayout(this);
            line.setOrientation(LinearLayout.HORIZONTAL);
            for (int col = 0; col < 4 && row * 4 + col < tiles.length; col++) {
                final int pos = row * 4 + col;
                Button tile = new Button(this);
                tiles[pos] = tile;
                tile.setText("?");
                tile.setTextColor(0xFFFFFFFF);
                tile.setBackgroundColor(0xFF243B35);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(52), 1);
                lp.setMargins(dp(2), dp(2), dp(2), dp(2));
                line.addView(tile, lp);
                tile.setOnClickListener(v -> {
                    if (missionComplete || waiting[0] || selected[0] == pos) return;
                    tile.setText(String.valueOf(values.get(pos)));
                    if (selected[0] < 0) { selected[0] = pos; return; }
                    final int first = selected[0];
                    selected[0] = -1;
                    if (values.get(first).equals(values.get(pos))) {
                        tiles[first].setEnabled(false);
                        tile.setEnabled(false);
                        matched[0]++;
                        progressView.setText(matched[0] + " / " + pairs);
                        if (matched[0] == pairs) completeMission();
                    } else {
                        waiting[0] = true;
                        new Handler(getMainLooper()).postDelayed(() -> {
                            if (isFinishing() || isDestroyed()) return;
                            tiles[first].setText("?");
                            tile.setText("?");
                            waiting[0] = false;
                        }, 700);
                    }
                });
            }
            card.addView(line, mlp());
        }
    }

    private void buildMath(LinearLayout card) {
        mission = "dismiss_math";
        missionLabel(card, "🧮", T("MATH MISSION", "مهمة الحساب"));
        progressView.setText(T("0  /  " + mathNeeded + " solved", N(0) + "  /  " + N(mathNeeded) + " محلولة"));
        card.addView(progressView, mlpM(0, 0, 0, dp(4)));
        card.addView(makeProgressBar(), mlp());

        TextView question = new TextView(this);
        question.setTextColor(0xFFFFFFFF); question.setTextSize(32);
        question.setTypeface(null, Typeface.BOLD);
        question.setGravity(Gravity.CENTER);
        card.addView(question, mlpM(0, dp(10), 0, dp(6)));

        mathDisplay = new TextView(this);
        mathDisplay.setText("?"); mathDisplay.setTextSize(22); mathDisplay.setTextColor(0xFFFFD580);
        mathDisplay.setTypeface(null, Typeface.BOLD); mathDisplay.setGravity(Gravity.CENTER);
        GradientDrawable db = new GradientDrawable();
        db.setColor(0xFF1A1A2E); db.setCornerRadius(dp(10)); db.setStroke(1, 0x44FFD580);
        mathDisplay.setBackground(db);
        mathDisplay.setPadding(dp(14), dp(10), dp(14), dp(10));
        card.addView(mathDisplay, mlpM(0, 0, 0, dp(10)));

        card.addView(buildNumPad(), mlp());

        int[] qa = newQuestion();
        curMathAnswer = qa[0];
        question.setText(formatQ(qa));

        final Runnable[] next = {() -> {
            int[] q2 = newQuestion();
            curMathAnswer = q2[0];
            question.setText(formatQ(q2));
            mathInputBuffer.setLength(0);
            mathDisplay.setText("?");
        }};

        numPadCheckAction = () -> {
            if (missionComplete) return;
            try {
                int val = Integer.parseInt(mathInputBuffer.toString().trim());
                if (val == curMathAnswer) {
                    mathSolved++;
                    progressBar.setProgress(mathSolved * 100 / mathNeeded);
                    if (mathSolved >= mathNeeded) { completeMission(); }
                    else { progressView.setText(T(mathSolved + "  /  " + mathNeeded + " solved", N(mathSolved) + "  /  " + N(mathNeeded) + " محلولة")); next[0].run(); }
                } else {
                    progressView.setText(T("✗ Wrong — try again", "✗ خطأ — حاول مجددًا"));
                    mathInputBuffer.setLength(0); mathDisplay.setText("?");
                }
            } catch (Exception ignored) {}
        };
    }

    // Tap-a-tasbih mission: recite dhikr by tapping the bead the chosen number of
    // times (3 / 5 / 10). Each tap advances the dhikr (SubhanAllah → Alhamdulillah
    // → Allahu Akbar) and the counter; the alarm only dismisses at the target.
    private void buildTasbih(LinearLayout card) {
        final String[] arDhikr = { "سُبْحَانَ اللَّهِ", "الْحَمْدُ لِلَّهِ", "اللَّهُ أَكْبَرُ" };
        final String[] enDhikr = { "SubhanAllah", "Alhamdulillah", "Allahu Akbar" };

        missionLabel(card, "📿", T("TASBIH", "التسبيح"));
        progressView.setText(T(N(0) + "  /  " + N(tasbihNeeded) + " dhikr", N(0) + "  /  " + N(tasbihNeeded) + " ذكر"));
        card.addView(progressView, mlpM(0, 0, 0, dp(6)));
        card.addView(makeProgressBar(), mlp());

        final TextView phrase = new TextView(this);
        phrase.setText(ar ? arDhikr[0] : (arDhikr[0] + "  ·  " + enDhikr[0]));
        phrase.setTextColor(0xFFFFD580); phrase.setTextSize(22);
        phrase.setTypeface(null, Typeface.BOLD); phrase.setGravity(Gravity.CENTER);
        card.addView(phrase, mlpM(0, dp(14), 0, dp(10)));

        FrameLayout bead = new FrameLayout(this);
        GradientDrawable bd = new GradientDrawable();
        bd.setShape(GradientDrawable.OVAL);
        bd.setColor(0xFF1D9E75); bd.setStroke(dp(3), 0xFF2ECC71);
        bead.setBackground(bd); bead.setClickable(true);
        LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(dp(140), dp(140));
        bp.gravity = Gravity.CENTER_HORIZONTAL; bp.setMargins(0, dp(6), 0, 0);
        TextView bl = new TextView(this);
        bl.setText(T("📿\nTAP", "📿\nاضغط")); bl.setTextSize(18); bl.setTextColor(0xFFFFFFFF);
        bl.setTypeface(null, Typeface.BOLD); bl.setGravity(Gravity.CENTER);
        bead.addView(bl, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        bead.setOnClickListener(v -> {
            if (missionComplete) return;
            tasbihCount++;
            try {
                android.os.Vibrator vib = (android.os.Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
                if (vib != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O)
                        vib.vibrate(android.os.VibrationEffect.createOneShot(25, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                    else vib.vibrate(25);
                }
            } catch (Exception ignored) {}
            if (progressBar != null) progressBar.setProgress(tasbihCount * 100 / tasbihNeeded);
            progressView.setText(T(N(tasbihCount) + "  /  " + N(tasbihNeeded) + " dhikr", N(tasbihCount) + "  /  " + N(tasbihNeeded) + " ذكر"));
            int idx = tasbihCount % 3;
            phrase.setText(ar ? arDhikr[idx] : (arDhikr[idx] + "  ·  " + enDhikr[idx]));
            bead.animate().scaleX(0.9f).scaleY(0.9f).setDuration(60)
                .withEndAction(() -> bead.animate().scaleX(1f).scaleY(1f).setDuration(60).start()).start();
            if (tasbihCount >= tasbihNeeded) completeMission();
        });
        card.addView(bead, bp);
    }

    private LinearLayout buildNumPad() {
        LinearLayout pad = new LinearLayout(this);
        pad.setOrientation(LinearLayout.VERTICAL);
        pad.setGravity(Gravity.CENTER);
        String[][] rows = {{"1","2","3"},{"4","5","6"},{"7","8","9"},{"⌫","0","✓"}};
        for (String[] row : rows) {
            LinearLayout rl = new LinearLayout(this);
            rl.setOrientation(LinearLayout.HORIZONTAL); rl.setGravity(Gravity.CENTER);
            for (String key : row) {
                Button btn = new Button(this);
                btn.setText(key); btn.setTextSize(18); btn.setTextColor(0xFFFFFFFF);
                btn.setTypeface(null, Typeface.BOLD); btn.setStateListAnimator(null);
                int sz = dp(52);
                LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(sz, sz);
                blp.setMargins(dp(4), dp(3), dp(4), dp(3));
                GradientDrawable bb = new GradientDrawable();
                bb.setShape(GradientDrawable.RECTANGLE); bb.setCornerRadius(dp(12));
                if ("✓".equals(key)) { bb.setColor(0xFF2ECC71); }
                else if ("⌫".equals(key)) { bb.setColor(0xFF2A2A40); btn.setTextColor(0xFFFF6B6B); }
                else { bb.setColor(0xFF1E1E36); bb.setStroke(1, 0x33FFFFFF); }
                btn.setBackground(bb); btn.setPadding(0,0,0,0);
                final String k = key;
                btn.setOnClickListener(v -> {
                    if (missionComplete) return;
                    if ("✓".equals(k)) { if (numPadCheckAction != null) numPadCheckAction.run(); }
                    else if ("⌫".equals(k)) {
                        if (mathInputBuffer.length() > 0) {
                            mathInputBuffer.deleteCharAt(mathInputBuffer.length()-1);
                            mathDisplay.setText(mathInputBuffer.length()==0 ? "?" : mathInputBuffer);
                        }
                    } else if (mathInputBuffer.length() < 6) {
                        mathInputBuffer.append(k);
                        mathDisplay.setText(mathInputBuffer);
                    }
                });
                rl.addView(btn, blp);
            }
            pad.addView(rl, mlp());
        }
        return pad;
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

    private android.widget.ProgressBar makeProgressBar() {
        progressBar = new android.widget.ProgressBar(
            this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100); progressBar.setProgress(0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP)
            progressBar.setProgressTintList(android.content.res.ColorStateList.valueOf(0xFF2ECC71));
        return progressBar;
    }

    private void completeMission() {
        missionComplete = true;
        if (progressView != null) progressView.setText(T("✓  Mission complete!", "✓  اكتملت المهمة!"));
        if (progressBar != null) progressBar.setProgress(100);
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
            dismissBtn.setText(T("Complete the mission to dismiss", "أتمم المهمة لإغلاق المنبه"));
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

    @Override public void onSensorChanged(SensorEvent e) {
        if (missionComplete) return;
        if (e.sensor.getType() == Sensor.TYPE_STEP_DETECTOR) {
            if (!"dismiss_walk_steps".equals(mission)) return;
            walkStepsCounted++;
            if (progressBar != null) progressBar.setProgress(walkStepsCounted * 100 / walkStepsNeeded);
            progressView.setText(T(walkStepsCounted + "  /  " + walkStepsNeeded + " steps", N(walkStepsCounted) + "  /  " + N(walkStepsNeeded) + " خطوة"));
            if (walkStepsCounted >= walkStepsNeeded) completeMission();
            return;
        }
        if (e.sensor.getType() != Sensor.TYPE_ACCELEROMETER) return;
        double g = Math.sqrt(e.values[0]*e.values[0]+e.values[1]*e.values[1]+e.values[2]*e.values[2]);
        long now = System.currentTimeMillis();
        if (g > 25 && now - lastShakeTs > 250) {
            lastShakeTs = now; shakeCount++;
            if (progressBar != null) progressBar.setProgress(shakeCount * 100 / shakeNeeded);
            progressView.setText(T(shakeCount + "  /  " + shakeNeeded + " shakes", N(shakeCount) + "  /  " + N(shakeNeeded) + " هزّة"));
            if (shakeCount >= shakeNeeded) completeMission();
        }
    }
    @Override public void onAccuracyChanged(Sensor s, int a) {}



    @Override protected void onDestroy() {
        if (adhanStopReceiver != null) {
            try { unregisterReceiver(adhanStopReceiver); } catch (Exception ignored) {}
            adhanStopReceiver = null;
        }
        releaseOwnSound();
        if (clockHandler != null && clockTick != null) clockHandler.removeCallbacks(clockTick);
        if (sensorManager != null) try { sensorManager.unregisterListener(this); } catch (Exception ignored) {}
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

    private int[] newQuestion() {
        Random r = new Random(); int a, b, op, ans;
        switch (difficulty == null ? "medium" : difficulty) {
            case "very_easy": a=1+r.nextInt(9);  b=1+r.nextInt(9);  op=0; break;
            case "easy":      a=5+r.nextInt(20); b=1+r.nextInt(15); op=r.nextInt(2); break;
            case "hard":      a=6+r.nextInt(12); b=6+r.nextInt(12); op=2; break;
            case "very_hard": a=11+r.nextInt(15);b=6+r.nextInt(13); op=2; break;
            case "very_super_hard": a=13+r.nextInt(25); b=12+r.nextInt(18); op=2; break;
            default:          a=2+r.nextInt(11); b=2+r.nextInt(11); op=2; break;
        }
        if (op==1 && b>a) { int t=a; a=b; b=t; }
        ans = op==0 ? a+b : op==1 ? a-b : a*b;
        return new int[]{ans, a, b, op};
    }

    private String formatQ(int[] qa) {
        return qa[1] + (qa[3]==0?" + ":qa[3]==1?" − ":" × ") + qa[2] + " = ?";
    }

    private String pickPhrase(String cat) {
        if (ar) return UiText.TYPING_AR[new Random().nextInt(UiText.TYPING_AR.length)];
        String[] arr;
        switch (cat==null?"affirmation":cat) {
            case "dhikr":  arr=new String[]{"La ilaha illa Allah","Subhan Allah wa bihamdih","Alhamdulillah for this day","Prayer is better than sleep","Astaghfirullah wa atubu ilayh","Allahu akbar kabira"}; break;
            case "motivational": arr=new String[]{"Discipline beats motivation","Win the morning win the day","No excuses only results"}; break;
            case "short":  arr=new String[]{"I am awake now","Get up and move","Rise and grind"}; break;
            case "study":  arr=new String[]{"Knowledge compounds daily","Focus creates the future"}; break;
            case "love":   arr=new String[]{"I choose to show up today","Be present for the people I love"}; break;
            case "basic":  arr=new String[]{"The early bird gets the worm","Time to start the day"}; break;
            default: arr=new String[]{"I am becoming my best self","I keep the promises I make to myself","Today I move toward my goals"}; break;
        }
        return arr[new Random().nextInt(arr.length)];
    }

    private interface OnText { void run(String s); }
    private static class SimpleWatcher implements TextWatcher {
        private final OnText cb;
        SimpleWatcher(OnText cb) { this.cb = cb; }
        @Override public void beforeTextChanged(CharSequence s,int a,int b,int c) {}
        @Override public void onTextChanged(CharSequence s,int a,int b,int c) {}
        @Override public void afterTextChanged(Editable s) { cb.run(s.toString()); }
    }
}
