package com.quranandazan.app;

import android.view.View;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

final class NativeScreenInsets {
    private NativeScreenInsets() {}

    static void apply(View view) {
        // Pad the scroll viewport by the bars, notch and keyboard, leaving its
        // child's design padding intact. Works on every API level (edge-to-edge
        // is enforced on 35+ and turned on by the activity below that).
        ViewCompat.setOnApplyWindowInsetsListener(view, (v, insets) -> {
            Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return insets;
        });
    }
}
