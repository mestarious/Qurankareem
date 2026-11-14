package com.quranandazan.app;

import android.os.Build;
import android.view.View;
import android.view.WindowInsets;

final class NativeScreenInsets {
    private NativeScreenInsets() {}

    static void apply(View view) {
        if (Build.VERSION.SDK_INT < 35) return;
        // Pad the scroll viewport, leaving its child's design padding intact.
        view.setOnApplyWindowInsetsListener((v, insets) -> {
            android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
    }
}
