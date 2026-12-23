package com.quranandazan.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.util.Random;

/**
 * Draws the alarm dismiss-mission as a TYPE_APPLICATION_OVERLAY system window.
 * Primary dismiss UI — AlarmRingActivity is only a fallback when overlay permission
 * is not granted.
 */
public final class AlarmMissionGate {

    private AlarmMissionGate() {}

    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static WindowManager windowManager;
    private static View          gateView;
    private static volatile boolean showing = false;

    private static Context appCtx;
    private static int     alarmId;
    private static String  alarmTask, alarmSound, mission, difficulty, typingCategory;
    private static int     mathNeeded, tapNeeded, shakeNeeded, autoDismissSecs;
    private static boolean snoozeEnabled;
    private static int     snoozeDurationMins, snoozeLimit, snoozeCount;

    private static int     mathSolved, tapCount, shakeCount, curMathAnswer;
    private static String  typingPhrase;
    private static boolean missionComplete;
    private static StringBuilder mathInputBuffer = new StringBuilder();

    private static SensorManager       sensorManager;
    private static SensorEventListener shakeListener;
    private static long lastShakeTs;

    private static TextView  progressView, clockView, mathDisplay;
    private static Button    dismissBtn;
    private static ProgressBar progressBar;
    private static Handler   clockHandler;
    private static Runnable  clockTick;
    private static Runnable  numPadCheckAction;

    public static boolean show(final Context ctx, final int id,
                               final String task, final String sound) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx))
            return false;
        if (showing) return true;

        appCtx = ctx.getApplicationContext();
        loadConfig(id, task, sound);
        if ("dismiss_walk_steps".equals(mission) || "dismiss_tasbih".equals(mission) || "dismiss_memory".equals(mission)) return false;

        final boolean[] ok = { false };
        final Runnable build = () -> ok[0] = buildAndAdd();

        if (Looper.myLooper() == Looper.getMainLooper()) {
            build.run();
        } else {
            final Object lock = new Object();
            final boolean[] done = { false };
            MAIN.post(() -> { build.run(); synchronized (lock) { done[0]=true; lock.notifyAll(); } });
            synchronized (lock) {
                long deadline = System.currentTimeMillis() + 1500;
                while (!done[0] && System.currentTimeMillis() < deadline)
                    try { lock.wait(200); } catch (InterruptedException ignored) {}
            }
        }
        if (ok[0]) showing = true;
        return ok[0];
    }

    public static boolean isShowing() { return showing; }

    private static boolean ar;
    private static String T(String en, String arText) { return ar ? arText : en; }
    private static String N(Object n) { return UiText.num(ar, n); }

    private static void loadConfig(int id, String task, String sound) {
        ar = appCtx != null && UiText.isAr(appCtx);
        alarmId    = id;
        alarmTask  = (task==null||task.isEmpty())  ? "Alarm"     : task;
        alarmSound = (sound==null||sound.isEmpty()) ? "awakening" : sound;

        SharedPreferences p = appCtx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE);
        mission        = p.getString("alarm_mission_" + alarmId, "dismiss_no_mission");
        difficulty     = p.getString("alarm_mdiff_"   + alarmId, "medium");
        mathNeeded     = Math.max(1, p.getInt("alarm_mmath_"  + alarmId, 3));
        tapNeeded      = Math.max(1, p.getInt("alarm_mtap_"   + alarmId, 20));
        shakeNeeded    = Math.max(1, p.getInt("alarm_mshake_" + alarmId, 30));
        typingCategory = p.getString("alarm_mtype_" + alarmId, "affirmation");
        autoDismissSecs= p.getInt("alarm_mauto_" + alarmId, 0);
        snoozeEnabled  = p.getBoolean("alarm_snz_en_"  + alarmId, true);
        snoozeDurationMins = Math.max(1, p.getInt("alarm_snz_dur_" + alarmId, 5));
        snoozeLimit    = p.getInt("alarm_snz_lim_"   + alarmId, 0);
        snoozeCount    = p.getInt("alarm_snz_count_" + alarmId, 0);
        if (mission == null) mission = "dismiss_no_mission";

        mathSolved = tapCount = shakeCount = curMathAnswer = 0;
        typingPhrase = ""; missionComplete = false; lastShakeTs = 0;
        mathInputBuffer = new StringBuilder(); numPadCheckAction = null;
    }

    private static boolean buildAndAdd() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                && !Settings.canDrawOverlays(appCtx)) return false;
            windowManager = (WindowManager) appCtx.getSystemService(Context.WINDOW_SERVICE);
            if (windowManager == null) return false;

            View view = buildView();

            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;

            WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                type,
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                    | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                    | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                android.graphics.PixelFormat.OPAQUE);
            lp.gravity       = Gravity.TOP | Gravity.START;
            lp.softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                             | WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN;

            view.setFocusableInTouchMode(true);
            view.setOnKeyListener((v, keyCode, event) -> keyCode == KeyEvent.KEYCODE_BACK);

            windowManager.addView(view, lp);
            gateView = view;
            startClock();
            return true;
        } catch (Throwable t) { gateView = null; return false; }
    }

    public static void hide(Context ctx) {
        Runnable r = () -> {
            if (clockHandler != null && clockTick != null) clockHandler.removeCallbacks(clockTick);
            try { if (sensorManager!=null && shakeListener!=null) sensorManager.unregisterListener(shakeListener); }
            catch (Throwable ignored) {}
            sensorManager = null; shakeListener = null;
            try { if (windowManager!=null && gateView!=null) windowManager.removeView(gateView); }
            catch (Throwable ignored) {}
            finally { gateView=null; showing=false; }
        };
        if (Looper.myLooper() == Looper.getMainLooper()) r.run(); else MAIN.post(r);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    //  Fixed UI — no scrolling anywhere
    //  root (LinearLayout vertical, MATCH_PARENT)
    //    header  (WRAP_CONTENT)
    //    spacer  (weight=1)
    //    card    (WRAP_CONTENT)
    //    spacer  (weight=1)
    //    buttons (WRAP_CONTENT)
    // ─────────────────────────────────────────────────────────────────────────────
    private static View buildView() {
        LinearLayout root = new LinearLayout(appCtx);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setClickable(true);
        GradientDrawable bg = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{ 0xFF0B0B1A, 0xFF111028, 0xFF080815 });
        root.setBackground(bg);
        root.setPadding(dp(20), dp(32), dp(20), dp(20));

        buildHeader(root);
        root.addView(spacer());

        LinearLayout card = makeCard();
        buildMissionArea(card);
        root.addView(card, mlp());

        root.addView(spacer());

        dismissBtn = new Button(appCtx);
        dismissBtn.setTextSize(16);
        dismissBtn.setTypeface(null, Typeface.BOLD);
        dismissBtn.setLetterSpacing(0.06f);
        dismissBtn.setStateListAnimator(null);
        dismissBtn.setPadding(dp(24), dp(16), dp(24), dp(16));
        dismissBtn.setOnClickListener(v -> { if (missionComplete) stopAlarmAndHide(); });
        root.addView(dismissBtn, mlp());
        refreshDismissBtn();

        if (snoozeEnabled && (snoozeLimit == 0 || snoozeCount < snoozeLimit)) {
            Button snooze = new Button(appCtx);
            int left = snoozeLimit == 0 ? -1 : (snoozeLimit - snoozeCount);
            snooze.setText(T("Snooze " + snoozeDurationMins + " min", "غفوة " + N(snoozeDurationMins) + " د")
                + (left >= 0 ? T("  (" + left + " left)", "  (متبقٍ " + N(left) + ")") : ""));
            snooze.setTextColor(0xFF8888AA); snooze.setTextSize(13);
            snooze.setTypeface(null, Typeface.NORMAL);
            snooze.setStateListAnimator(null);
            GradientDrawable tb = new GradientDrawable(); tb.setColor(0x00000000);
            snooze.setBackground(tb);
            snooze.setPadding(dp(24), dp(10), dp(24), dp(10));
            LinearLayout.LayoutParams slp = mlp(); slp.setMargins(0, dp(2), 0, 0);
            snooze.setOnClickListener(v -> doSnooze());
            root.addView(snooze, slp);
        }

        if ("dismiss_auto_dismiss".equals(mission) && autoDismissSecs > 0)
            progressView.postDelayed(AlarmMissionGate::completeMission, autoDismissSecs * 1000L);

        return root;
    }

    private static void buildHeader(LinearLayout root) {
        clockView = new TextView(appCtx);
        clockView.setTextSize(52); clockView.setTextColor(0xFFFFFFFF);
        clockView.setTypeface(null, Typeface.BOLD);
        clockView.setGravity(Gravity.CENTER);
        root.addView(clockView, mlp());

        TextView dateV = new TextView(appCtx);
        dateV.setText(new java.text.SimpleDateFormat("EEEE, MMM d",
            ar ? new java.util.Locale("ar") : java.util.Locale.getDefault()).format(new java.util.Date()));
        dateV.setTextSize(12); dateV.setTextColor(0xFF5E5E88); dateV.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams dlp = mlp(); dlp.setMargins(0, dp(2), 0, 0);
        root.addView(dateV, dlp);

        android.view.View div = new android.view.View(appCtx);
        div.setBackgroundColor(0x22FFFFFF);
        LinearLayout.LayoutParams divlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        divlp.setMargins(dp(40), dp(12), dp(40), dp(10));
        root.addView(div, divlp);

        TextView taskV = new TextView(appCtx);
        taskV.setText("⏰  " + alarmTask);
        taskV.setTextSize(18); taskV.setTextColor(0xFFFFD580);
        taskV.setTypeface(null, Typeface.BOLD); taskV.setGravity(Gravity.CENTER);
        root.addView(taskV, mlp());
    }

    private static void startClock() {
        clockHandler = new Handler(Looper.getMainLooper());
        clockTick = new Runnable() {
            @Override public void run() {
                if (clockView != null && showing) {
                    clockView.setText(new java.text.SimpleDateFormat("hh:mm a",
                        java.util.Locale.getDefault()).format(new java.util.Date()));
                    clockHandler.postDelayed(this, 10_000);
                }
            }
        };
        clockTick.run();
    }

    private static void buildMissionArea(LinearLayout card) {
        progressView = new TextView(appCtx);
        progressView.setTextColor(0xFFFFD580); progressView.setTextSize(13);
        progressView.setGravity(Gravity.CENTER);
        progressView.setTypeface(null, Typeface.BOLD);

        String m = mission == null ? "dismiss_no_mission" : mission;

        if ("dismiss_no_mission".equals(m) || "dismiss_auto_dismiss".equals(m)) {
            missionComplete = !"dismiss_auto_dismiss".equals(m);
            missionLabel(card, "🔔", missionComplete ? T("NO MISSION", "بدون مهمة") : T("AUTO DISMISS", "إغلاق تلقائي"));
            progressView.setText(missionComplete
                ? T("Tap DISMISS to stop the alarm", "اضغط إغلاق لإيقاف المنبه")
                : T("⏱  Auto-dismissing in " + autoDismissSecs + "s…", "⏱  إغلاق تلقائي خلال " + N(autoDismissSecs) + " ث…"));
            card.addView(progressView, mlpM(0, dp(6), 0, 0));
            return;
        }

        if ("dismiss_taptap".equals(m)) {
            missionLabel(card, "👆", T("TAP MISSION", "مهمة الضغط"));
            progressView.setText(T("0  /  " + tapNeeded + " taps", N(0) + "  /  " + N(tapNeeded) + " ضغطة"));
            card.addView(progressView, mlpM(0, 0, 0, dp(6)));
            card.addView(makeProgressBar(), mlp());

            FrameLayout circle = new FrameLayout(appCtx);
            GradientDrawable cd = new GradientDrawable();
            cd.setShape(GradientDrawable.OVAL); cd.setColor(0xFFE24B4A);
            circle.setBackground(cd); circle.setClickable(true);
            LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(dp(120), dp(120));
            cp.gravity = Gravity.CENTER_HORIZONTAL; cp.setMargins(0, dp(12), 0, 0);
            TextView tl = new TextView(appCtx);
            tl.setText(T("TAP\n👆", "اضغط\n👆")); tl.setTextSize(18); tl.setTextColor(0xFFFFFFFF);
            tl.setTypeface(null, Typeface.BOLD); tl.setGravity(Gravity.CENTER);
            circle.addView(tl, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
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

            TextView hint = new TextView(appCtx);
            hint.setText(T("Type this exactly:", "اكتبها كما هي:"));
            hint.setTextColor(0xFF6666AA); hint.setTextSize(11); hint.setGravity(Gravity.CENTER);
            card.addView(hint, mlpM(0, 0, 0, dp(6)));

            TextView phrase = new TextView(appCtx);
            phrase.setText(ar ? "«" + typingPhrase + "»" : "\"" + typingPhrase + "\"");
            phrase.setTextColor(0xFFFFD580); phrase.setTextSize(15);
            phrase.setTypeface(null, Typeface.BOLD); phrase.setGravity(Gravity.CENTER);
            phrase.setPadding(dp(10), dp(10), dp(10), dp(10));
            GradientDrawable pb2 = new GradientDrawable(); pb2.setColor(0x22FFD580); pb2.setCornerRadius(dp(10));
            phrase.setBackground(pb2);
            card.addView(phrase, mlpM(0, 0, 0, dp(12)));

            EditText input = new EditText(appCtx);
            input.setHint(T("Type here…", "اكتب هنا…")); input.setTextColor(0xFFFFFFFF); input.setHintTextColor(0xFF444466);
            input.setTextSize(14);
            GradientDrawable ib = new GradientDrawable();
            ib.setColor(0xFF1A1A2E); ib.setCornerRadius(dp(10)); ib.setStroke(1, 0x33FFFFFF);
            input.setBackground(ib); input.setPadding(dp(14), dp(12), dp(14), dp(12));
            input.addTextChangedListener(new SimpleWatcher(s -> {
                if (!missionComplete && s.trim().equalsIgnoreCase(typingPhrase.trim())) completeMission();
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
            TextView sh = new TextView(appCtx);
            sh.setText(T("📱  Shake your phone vigorously", "📱  هُزّ هاتفك بقوة"));
            sh.setTextColor(0xFF8888AA); sh.setTextSize(13); sh.setGravity(Gravity.CENTER);
            card.addView(sh, mlpM(0, dp(14), 0, 0));
            sensorManager = (SensorManager) appCtx.getSystemService(Context.SENSOR_SERVICE);
            if (sensorManager != null) {
                Sensor accel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
                if (accel != null) {
                    shakeListener = new SensorEventListener() {
                        @Override public void onSensorChanged(SensorEvent e) {
                            if (missionComplete || e.sensor.getType() != Sensor.TYPE_ACCELEROMETER) return;
                            double g = Math.sqrt(e.values[0]*e.values[0]+e.values[1]*e.values[1]+e.values[2]*e.values[2]);
                            long now = System.currentTimeMillis();
                            if (g > 25 && now - lastShakeTs > 250) {
                                lastShakeTs = now; shakeCount++;
                                MAIN.post(() -> {
                                    if (progressBar!=null) progressBar.setProgress(shakeCount*100/shakeNeeded);
                                    progressView.setText(T(shakeCount + "  /  " + shakeNeeded + " shakes", N(shakeCount) + "  /  " + N(shakeNeeded) + " هزّة"));
                                    if (shakeCount >= shakeNeeded) completeMission();
                                });
                            }
                        }
                        @Override public void onAccuracyChanged(Sensor s, int a) {}
                    };
                    sensorManager.registerListener(shakeListener, accel, SensorManager.SENSOR_DELAY_GAME);
                    return;
                }
            }
            mission = "dismiss_math"; card.removeAllViews(); buildMathMission(card); return;
        }

        buildMathMission(card);
    }

    private static void buildMathMission(LinearLayout card) {
        mission = "dismiss_math";
        missionLabel(card, "🧮", T("MATH MISSION", "مهمة الحساب"));
        progressView.setText(T("0  /  " + mathNeeded + " solved", N(0) + "  /  " + N(mathNeeded) + " محلولة"));
        card.addView(progressView, mlpM(0, 0, 0, dp(4)));
        card.addView(makeProgressBar(), mlp());

        final TextView question = new TextView(appCtx);
        question.setTextColor(0xFFFFFFFF); question.setTextSize(32);
        question.setTypeface(null, Typeface.BOLD); question.setGravity(Gravity.CENTER);
        card.addView(question, mlpM(0, dp(10), 0, dp(6)));

        mathDisplay = new TextView(appCtx);
        mathDisplay.setText("?"); mathDisplay.setTextSize(22); mathDisplay.setTextColor(0xFFFFD580);
        mathDisplay.setTypeface(null, Typeface.BOLD); mathDisplay.setGravity(Gravity.CENTER);
        GradientDrawable db = new GradientDrawable();
        db.setColor(0xFF1A1A2E); db.setCornerRadius(dp(10)); db.setStroke(1, 0x44FFD580);
        mathDisplay.setBackground(db); mathDisplay.setPadding(dp(14), dp(10), dp(14), dp(10));
        card.addView(mathDisplay, mlpM(0, 0, 0, dp(10)));

        card.addView(buildNumPad(), mlp());

        int[] qa = newQuestion();
        curMathAnswer = qa[0];
        question.setText(formatQ(qa));

        final Runnable[] next = {() -> {
            int[] q2 = newQuestion();
            curMathAnswer = q2[0];
            question.setText(formatQ(q2));
            mathInputBuffer.setLength(0); mathDisplay.setText("?");
        }};

        numPadCheckAction = () -> {
            if (missionComplete) return;
            try {
                int val = Integer.parseInt(mathInputBuffer.toString().trim());
                if (val == curMathAnswer) {
                    mathSolved++; progressBar.setProgress(mathSolved * 100 / mathNeeded);
                    if (mathSolved >= mathNeeded) completeMission();
                    else { progressView.setText(T(mathSolved + "  /  " + mathNeeded + " solved", N(mathSolved) + "  /  " + N(mathNeeded) + " محلولة")); next[0].run(); }
                } else {
                    progressView.setText(T("✗ Wrong — try again", "✗ خطأ — حاول مجددًا"));
                    mathInputBuffer.setLength(0); mathDisplay.setText("?");
                }
            } catch (Exception ignored) {}
        };
    }

    private static LinearLayout buildNumPad() {
        LinearLayout pad = new LinearLayout(appCtx);
        pad.setOrientation(LinearLayout.VERTICAL); pad.setGravity(Gravity.CENTER);
        String[][] rows = {{"1","2","3"},{"4","5","6"},{"7","8","9"},{"⌫","0","✓"}};
        for (String[] row : rows) {
            LinearLayout rl = new LinearLayout(appCtx);
            rl.setOrientation(LinearLayout.HORIZONTAL); rl.setGravity(Gravity.CENTER);
            for (String key : row) {
                Button btn = new Button(appCtx);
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
                    if ("✓".equals(k)) { if (numPadCheckAction!=null) numPadCheckAction.run(); }
                    else if ("⌫".equals(k)) {
                        if (mathInputBuffer.length()>0) {
                            mathInputBuffer.deleteCharAt(mathInputBuffer.length()-1);
                            mathDisplay.setText(mathInputBuffer.length()==0?"?":mathInputBuffer);
                        }
                    } else if (mathInputBuffer.length()<6) {
                        mathInputBuffer.append(k); mathDisplay.setText(mathInputBuffer);
                    }
                });
                rl.addView(btn, blp);
            }
            pad.addView(rl, mlp());
        }
        return pad;
    }

    private static void missionLabel(LinearLayout card, String icon, String label) {
        LinearLayout row = new LinearLayout(appCtx);
        row.setOrientation(LinearLayout.HORIZONTAL); row.setGravity(Gravity.CENTER);
        TextView iv = new TextView(appCtx); iv.setText(icon); iv.setTextSize(16); iv.setPadding(0,0,dp(8),0);
        TextView lv = new TextView(appCtx); lv.setText(label); lv.setTextSize(10);
        lv.setTextColor(0xFF7777AA); lv.setTypeface(null, Typeface.BOLD); lv.setLetterSpacing(0.18f);
        row.addView(iv); row.addView(lv);
        card.addView(row, mlpM(0, 0, 0, dp(10)));
    }

    private static ProgressBar makeProgressBar() {
        progressBar = new ProgressBar(appCtx, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100); progressBar.setProgress(0);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP)
            progressBar.setProgressTintList(ColorStateList.valueOf(0xFF2ECC71));
        return progressBar;
    }

    private static LinearLayout makeCard() {
        LinearLayout card = new LinearLayout(appCtx);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(16), dp(16), dp(16), dp(16));
        GradientDrawable cb = new GradientDrawable();
        cb.setColor(0xFF131326); cb.setCornerRadius(dp(18)); cb.setStroke(1, 0x33FFFFFF);
        card.setBackground(cb);
        return card;
    }

    private static void completeMission() {
        missionComplete = true;
        if (progressView != null) progressView.setText(T("✓  Mission complete!", "✓  اكتملت المهمة!"));
        if (progressBar != null) progressBar.setProgress(100);
        refreshDismissBtn();
        stopAlarmAndHide();
    }

    private static void refreshDismissBtn() {
        if (dismissBtn == null) return;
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

    private static void stopAlarmAndHide() {
        AlarmReceiver.cancelSnooze(appCtx, alarmId);
        AlarmReceiver.cancelNotification(appCtx, alarmId);
        AlarmReceiver.recordDismissal(appCtx, alarmId);
        appCtx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().putInt("alarm_snz_count_" + alarmId, 0).apply();
        Intent svc = new Intent(appCtx, AlarmRingService.class); svc.setAction("STOP");
        try { appCtx.startService(svc); } catch (Exception ignored) {}
        Intent main = new Intent(appCtx, MainActivity.class);
        main.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        main.putExtra("alarmDismissed", true);
        // Same adhkar deep link as AlarmRingActivity; the overlay is the usual dismiss path.
        if (alarmId == 5400001) main.putExtra("openAdhkar", "morning");
        else if (alarmId == 5400002) main.putExtra("openAdhkar", "evening");
        try { appCtx.startActivity(main); } catch (Exception ignored) {}
        hide(appCtx);
    }

    private static void doSnooze() {
        long at = System.currentTimeMillis() + snoozeDurationMins * 60_000L;
        if (!AlarmReceiver.scheduleSnooze(appCtx, alarmId, at)) {
            android.widget.Toast.makeText(appCtx, "Cannot snooze. Check exact alarm permission.",
                android.widget.Toast.LENGTH_LONG).show();
            return;
        }
        snoozeCount++;
        appCtx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .edit().putInt("alarm_snz_count_" + alarmId, snoozeCount).apply();
        Intent svc = new Intent(appCtx, AlarmRingService.class); svc.setAction("STOP");
        try { appCtx.startService(svc); } catch (Exception ignored) {}
        hide(appCtx);
    }

    // ── Helpers ──────────────────────────────────────────────────────────────────
    private static LinearLayout.LayoutParams mlp() {
        return new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }
    private static LinearLayout.LayoutParams mlpM(int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = mlp(); lp.setMargins(l,t,r,b); return lp;
    }
    private static android.view.View spacer() {
        android.view.View v = new android.view.View(appCtx);
        v.setLayoutParams(new LinearLayout.LayoutParams(0, 0, 1f));
        return v;
    }
    private static int dp(int v) {
        return Math.round(v * appCtx.getResources().getDisplayMetrics().density);
    }

    private static int[] newQuestion() {
        Random r = new Random(); int a, b, op, ans;
        switch (difficulty==null?"medium":difficulty) {
            case "very_easy": a=1+r.nextInt(9);  b=1+r.nextInt(9);  op=0; break;
            case "easy":      a=5+r.nextInt(20); b=1+r.nextInt(15); op=r.nextInt(2); break;
            case "hard":      a=6+r.nextInt(12); b=6+r.nextInt(12); op=2; break;
            case "very_hard": a=11+r.nextInt(15);b=6+r.nextInt(13); op=2; break;
            case "very_super_hard": a=13+r.nextInt(25); b=12+r.nextInt(18); op=2; break;
            default:          a=2+r.nextInt(11); b=2+r.nextInt(11); op=2; break;
        }
        if (op==1 && b>a) { int t=a; a=b; b=t; }
        ans = op==0?a+b:op==1?a-b:a*b;
        return new int[]{ans, a, b, op};
    }

    private static String formatQ(int[] qa) {
        return qa[1] + (qa[3]==0?" + ":qa[3]==1?" − ":" × ") + qa[2] + " = ?";
    }

    private static String pickPhrase(String cat) {
        if (ar) return UiText.TYPING_AR[new java.util.Random().nextInt(UiText.TYPING_AR.length)];
        String[] arr;
        switch (cat==null?"affirmation":cat) {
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
