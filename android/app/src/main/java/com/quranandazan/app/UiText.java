package com.quranandazan.app;

import android.content.Context;

/** App UI language for native screens (alarm ring, overlays). Saved by AppBlocker.setUiLanguage. */
public final class UiText {
    private UiText() {}

    public static boolean isAr(Context ctx) {
        return "ar".equals(ctx.getSharedPreferences("AlarmData", Context.MODE_PRIVATE)
            .getString("ui_lang", "en"));
    }

    /** Western digits → Arabic-Indic digits when the UI is Arabic. */
    public static String num(boolean ar, Object n) {
        String s = String.valueOf(n);
        if (!ar) return s;
        StringBuilder b = new StringBuilder(s.length());
        for (char c : s.toCharArray()) b.append(c >= '0' && c <= '9' ? (char) ('٠' + (c - '0')) : c);
        return b.toString();
    }

}
