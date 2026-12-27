package com.quranandazan.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * "Did you pray …?" as a real phone notification with Yes / No / Later buttons.
 *
 * JS (src/muslim/reminders.ts → syncCheckIns) hands over the upcoming check-ins
 * via AzanPlugin.scheduleCheckIns; each is armed with AlarmManager. When it
 * fires this receiver posts a heads-up notification. Tapping a button is handled
 * right here, in the background — the app does NOT open:
 *   Yes   → answer saved for the app (consumeCheckInAnswers) and, if the prayer
 *           lock is holding apps for this prayer, it is released at once.
 *   No    → answer saved (the app adds it to Qada next time it opens).
 *   Later → the same notification comes back in 30 minutes.
 * Tapping the notification body just opens the app.
 */
public class PrayerCheckInReceiver extends BroadcastReceiver {

    static final String ACTION_SHOW   = "com.quranandazan.checkin.SHOW";
    static final String ACTION_ANSWER = "com.quranandazan.checkin.ANSWER";
    static final String PREFS = "PrayerCheckInPrefs";
    private static final String K_ITEMS = "items";      // JSON array last scheduled (for reboot)
    private static final String K_ANSWERS = "answers";  // JSON array waiting for the app
    private static final String K_LATER = "later_prayer_"; // + prayer date and name
    private static final String CHANNEL = "qa_checkin_v1";
    private static final long LATER_MS = 30 * 60_000L;

    // ── Scheduling ────────────────────────────────────────────────────────────

    /** Replace all scheduled check-ins with `items`: [{ id, at, ymd, p, title, body, yes, no, later }]. */
    static synchronized void schedule(Context ctx, String json) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cancelAll(ctx, sp.getString(K_ITEMS, "[]"));
        SharedPreferences.Editor update = sp.edit().putString(K_ITEMS, json == null ? "[]" : json);
        long now = System.currentTimeMillis();
        for (java.util.Map.Entry<String, ?> entry : sp.getAll().entrySet()) {
            if (entry.getKey().startsWith(K_LATER) &&
                (entry.getValue() instanceof Long) &&
                (json == null || json.equals("[]") || (Long) entry.getValue() <= now)) {
                update.remove(entry.getKey());
            }
        }
        update.apply();
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) {
                JSONObject it = a.getJSONObject(i);
                // A "Later" still pending wins over the original time.
                long at = Math.max(it.optLong("at"), sp.getLong(laterKey(it), 0));
                if (at > now) arm(ctx, it, at);
            }
        } catch (Exception ignored) {}
    }

    /** After a reboot alarms are gone — re-arm whatever is still in the future. */
    static void rescheduleFromPrefs(Context ctx) {
        schedule(ctx, ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(K_ITEMS, "[]"));
    }

    private static void cancelAll(Context ctx, String json) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        try {
            JSONArray a = new JSONArray(json);
            for (int i = 0; i < a.length(); i++) {
                JSONObject it = a.getJSONObject(i);
                if (am != null) am.cancel(showIntent(ctx, it));
            }
        } catch (Exception ignored) {}
    }

    private static PendingIntent showIntent(Context ctx, JSONObject it) {
        Intent i = new Intent(ctx, PrayerCheckInReceiver.class).setAction(ACTION_SHOW).putExtra("item", it.toString());
        return PendingIntent.getBroadcast(ctx, it.optInt("id"), i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void arm(Context ctx, JSONObject it, long at) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = showIntent(ctx, it);
        try {
            boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms();
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (Exception e) {
            try { am.set(AlarmManager.RTC_WAKEUP, at, pi); } catch (Exception ignored) {}
        }
    }

    private static String laterKey(JSONObject item) {
        return K_LATER + item.optString("ymd") + ":" + item.optString("p");
    }

    private static boolean isScheduled(Context ctx, JSONObject requested) {
        try {
            JSONArray entries = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getString(K_ITEMS, "[]"));
            for (int i = 0; i < entries.length(); i++) {
                if (laterKey(entries.getJSONObject(i)).equals(laterKey(requested))) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    // ── Receiving ─────────────────────────────────────────────────────────────

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        JSONObject it;
        try { it = new JSONObject(intent.getStringExtra("item")); } catch (Exception e) { return; }
        if (ACTION_SHOW.equals(action)) {
            if (!isScheduled(ctx, it) || isAnswered(ctx, it.optString("ymd"), it.optString("p"))) return;
            post(ctx, it);
        } else if (ACTION_ANSWER.equals(action)) {
            String status = intent.getStringExtra("status");
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(it.optInt("id"));
            if ("later".equals(status)) {
                if (!isScheduled(ctx, it)) return;
                long at = System.currentTimeMillis() + LATER_MS;
                ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(laterKey(it), at).apply();
                arm(ctx, it, at);
                return;
            }
            try {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                if (am != null) am.cancel(showIntent(ctx, it));
            } catch (Exception ignored) {}
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(laterKey(it)).apply();
            saveAnswer(ctx, it.optString("ymd"), it.optString("p"), status);
        }
    }

    private static void post(Context ctx, JSONObject it) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Did you pray?", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Asks after each prayer whether you prayed, with Yes / No buttons");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        }
        int id = it.optInt("id");
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent body = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        Notification n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_icon)
            .setLargeIcon(NotifIcon.large(ctx))
            .setColor(0xFF059B52)
            .setContentTitle(it.optString("title"))
            .setContentText(it.optString("body"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setAutoCancel(true)
            .setContentIntent(body)
            .addAction(0, it.optString("yes", "✅ Yes"), answerIntent(ctx, it, "prayed", 1))
            .addAction(0, it.optString("no", "❌ No"), answerIntent(ctx, it, "missed", 2))
            .addAction(0, it.optString("later", "⏰ Later"), answerIntent(ctx, it, "later", 3))
            .build();
        try { nm.notify(id, n); } catch (Exception ignored) {}
    }

    private static PendingIntent answerIntent(Context ctx, JSONObject it, String status, int slot) {
        Intent i = new Intent(ctx, PrayerCheckInReceiver.class).setAction(ACTION_ANSWER)
            .putExtra("item", it.toString()).putExtra("status", status);
        return PendingIntent.getBroadcast(ctx, it.optInt("id") * 10 + slot, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ── Answers waiting for the app ──────────────────────────────────────────

    private static synchronized void saveAnswer(Context ctx, String ymd, String prayer, String status) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray a = new JSONArray(sp.getString(K_ANSWERS, "[]"));
            a.put(new JSONObject().put("ymd", ymd).put("p", prayer).put("status", status));
            sp.edit().putString(K_ANSWERS, a.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static synchronized boolean isAnswered(Context ctx, String ymd, String prayer) {
        try {
            JSONArray a = new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(K_ANSWERS, "[]"));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                if (ymd.equals(o.optString("ymd")) && prayer.equals(o.optString("p"))) return true;
            }
        } catch (Exception ignored) {}
        return false;
    }

    /** The answers waiting for the app, without clearing them (lock-screen wallpaper). */
    static synchronized JSONArray peekAnswers(Context ctx) {
        try { return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(K_ANSWERS, "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    /** Returns and clears the answers given from notifications. */
    static synchronized String consumeAnswers(Context ctx) {
        SharedPreferences sp = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String v = sp.getString(K_ANSWERS, "[]");
        sp.edit().putString(K_ANSWERS, "[]").apply();
        return v;
    }
}
