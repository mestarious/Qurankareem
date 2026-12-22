import { useEffect } from 'react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

// Padding for full-screen overlays: `px` on every side plus the system-bar /
// notch inset on that side (the --sa-* vars are defined in index.css).
export const safePad = (px = 0) =>
  `calc(${px}px + var(--sa-t)) calc(${px}px + var(--sa-r)) calc(${px}px + var(--sa-b)) calc(${px}px + var(--sa-l))`;

// Status/nav bar icon colour for a full-screen overlay: light icons over a dark
// background, dark icons over a light one. Restores the app theme's style on close.
export function useBarIcons(darkBg: boolean) {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const set = (dark: boolean) =>
      SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
    set(darkBg);
    return () => { set(document.documentElement.dataset.theme === 'night'); };
  }, [darkBg]);
}
