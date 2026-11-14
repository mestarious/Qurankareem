import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// Self-hosted fonts (bundled, work offline) — replaces the remote Google Fonts @import.
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource/amiri-quran';   // Uthmani Quran typeface for the reader (offline)
import './index.css';

// Suppress benign sandboxed Vite WebSocket errors and unhandled rejections
const isBenignViteError = (msg: string): boolean => {
  return (
    msg.includes('WebSocket') || 
    msg.includes('websocket') || 
    msg.includes('vite') || 
    msg.includes('HMR')
  );
};

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  if (reason) {
    const msg = reason.message || String(reason);
    if (isBenignViteError(msg)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
});

window.addEventListener('error', (event) => {
  const msg = event.message || '';
  if (isBenignViteError(msg)) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Fade out the branded boot splash only once the app has actually mounted and
// painted — NOT on a fixed timer. A fixed timer dropped the splash before the
// React tree had rendered on slow cold starts, revealing a half-drawn/blank
// screen (the "flash/overlap on open"). App dispatches 'app-ready' after its
// first paint; we keep a short minimum so the branding is seen, and a hard
// fallback so the splash can never get stuck.
{
  const splash = document.getElementById('app-splash');
  if (splash) {
    const MIN_MS = 600, MAX_MS = 4000;
    const start = Date.now();
    let hidden = false;
    const hide = () => {
      if (hidden) return;
      hidden = true;
      splash.classList.add('app-splash--hide');
      setTimeout(() => splash.remove(), 500);
    };
    window.addEventListener('app-ready', () => {
      setTimeout(hide, Math.max(0, MIN_MS - (Date.now() - start)));
    }, { once: true });
    setTimeout(hide, MAX_MS); // safety net — never leave the splash up forever
  }
}

// A service worker inside a Capacitor native app is harmful: a previously-registered
// one cached the whole app and kept serving STALE JS even after reinstalls/rebuilds.
// Actively unregister any existing SW and wipe all cache storage so the app always
// runs the latest bundled build.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations()
    .then((regs) => regs.forEach((r) => r.unregister()))
    .catch(() => {});
}
if (typeof caches !== 'undefined' && caches.keys) {
  caches.keys().then((keys) => keys.forEach((k) => caches.delete(k))).catch(() => {});
}

