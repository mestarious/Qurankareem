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
  // EdgeToEdge.enable() with transparent bars; combined with viewport-fit=cover
  // (index.html), 'native' makes the WebView draw UNDER the bars on modern
  // Chromium (>=140) and fills env(safe-area-inset-*) with the real bar sizes, so
  // the web layer pads itself — the layout Google's edge-to-edge guidance asks
  // for. On older WebViews 'native' safely falls back to insetting the WebView
  // with env(*) = 0px (the pre-1.10 behaviour), so nothing is drawn under the bars.
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_icon',
      iconColor: '#059B52',
    },
    SystemBars: {
      insetsHandling: 'native',
    },
  },
  ios: {
    backgroundColor: '#059B52',
    // The app draws its own dark chrome edge-to-edge; never inset the WebView.
    contentInset: 'never',
    scheme: 'QuranAzan',
  },
};

export default config;
