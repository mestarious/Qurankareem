import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.quranandazan.app',
  appName: 'Quran & Azan',
  webDir: 'dist',
  // Brand-green WebView/window background so there is NO white flash while the
  // WebView initialises and before the HTML splash paints.
  backgroundColor: '#059B52',
  android: {
    // WebView background shown during the brief frame before index.html paints
    // its green boot splash. Matches the splash / window background (#026a37 —
    // the same as html,body in index.html and @color/m360WindowBg) so cold start
    // is a seamless green, with NO black flash while the WebView initialises.
    backgroundColor: '#026a37',
  },
  // True edge-to-edge (Android 15 / SDK 35+). MainActivity calls
  // EdgeToEdge.enable() with transparent bars; with viewport-fit=cover
  // (index.html) the WebView draws UNDER the bars on modern Chromium (>=140),
  // and the SystemBars plugin's default 'css' insets handling fills
  // --safe-area-inset-* with the real bar sizes, so the web layer pads itself
  // (--sa-* in index.css) — the layout Google's edge-to-edge guidance asks for.
  // On older WebViews it falls back to insetting the WebView, drawing nothing
  // under the bars.
  plugins: {
    // index.html already sets viewport-fit=cover, so tell the plugin up front and
    // the layout doesn't jump while it works the value out.
    SystemBars: {
      initialViewportFitValueHint: 'cover',
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#059B52',
    },
  },
};

export default config;
