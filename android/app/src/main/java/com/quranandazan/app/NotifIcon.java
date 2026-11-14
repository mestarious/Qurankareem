package com.quranandazan.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

/**
 * The app's colour icon, for setLargeIcon on every notification we post.
 *
 * Android draws a notification's SMALL icon (the status bar, and the badge on
 * the notification itself) as a flat single-colour silhouette — it keeps only
 * the alpha channel, so a colour image there would come out a solid blob. The
 * LARGE icon is the only place a notification can carry the app's artwork, so
 * every builder sets it and users see the real app icon in the shade.
 *
 * Decoded once and cached: notifications are posted from receivers and services
 * that come and go, and the bitmap is small (192px).
 */
final class NotifIcon {
    private static Bitmap cached;

    private NotifIcon() {}

    /** The colour app icon, or null if it could not be decoded (never fatal). */
    static synchronized Bitmap large(Context ctx) {
        if (cached == null || cached.isRecycled()) {
            try {
                cached = BitmapFactory.decodeResource(
                    ctx.getApplicationContext().getResources(), R.drawable.ic_notif_large);
            } catch (Throwable ignored) {
                return null;
            }
        }
        return cached;
    }
}
