package com.quranandazan.app;

import android.content.BroadcastReceiver;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Runs receiver work off the main thread. Receivers fire as the process starts,
 * often while the user is opening the app, so disk and binder work there delays
 * the first window and causes "no focused window" ANRs. One thread keeps alarm
 * restores from racing each other.
 */
final class BackgroundWork {
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "qa-receiver-work");
        t.setPriority(Thread.NORM_PRIORITY - 1);
        return t;
    });

    private BackgroundWork() {}

    static void run(BroadcastReceiver receiver, String tag, Runnable work) {
        BroadcastReceiver.PendingResult pending = receiver.goAsync();
        EXECUTOR.execute(() -> {
            try {
                work.run();
            } catch (RuntimeException error) {
                android.util.Log.w(tag, "Background receiver work failed", error);
            } finally {
                pending.finish();
            }
        });
    }
}
