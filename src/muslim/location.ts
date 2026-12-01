// Cross-platform location fetch. @capacitor/geolocation resolves to the native
// CLLocationManager on iOS, FusedLocation on Android, and navigator.geolocation
// on web — one call, three platforms.
//
import { Geolocation } from '@capacitor/geolocation';
import { Capacitor } from '@capacitor/core';
import AppBlocker from '../plugins/AzanNative';

export type LocationFailReason = 'denied' | 'unavailable' | 'timeout' | 'unknown';

export class LocationError extends Error {
  reason: LocationFailReason;
  details: string;
  constructor(reason: LocationFailReason, message: string, details = '') {
    super(message);
    this.name = 'LocationError';
    this.reason = reason;
    this.details = details;
  }
}

type Coords = { lat: number; lng: number };

async function requestLocationPermission(): Promise<boolean> {
  const current = await Geolocation.checkPermissions();
  const status = current.location === 'granted' || current.coarseLocation === 'granted'
    || current.location === 'denied'
    ? current
    : await Geolocation.requestPermissions({ permissions: ['location'] });

  if (status.location !== 'granted' && status.coarseLocation !== 'granted') {
    throw new LocationError('denied', 'Location permission was denied.');
  }
  return status.location === 'granted';
}

/** One getCurrentPosition attempt via the Capacitor plugin (fused provider). */
async function getOnce(opts: { enableHighAccuracy: boolean; timeout: number; maximumAge: number }): Promise<Coords> {
  const pos = await Geolocation.getCurrentPosition(opts);
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

/** One attempt via the WebView's own navigator.geolocation. On Android this
 *  goes through a DIFFERENT provider path than the Capacitor plugin, so it often
 *  succeeds when the plugin's fused-location call fails (e.g. flaky Play
 *  Services on Transsion/Redmi devices). */
function webGeo(enableHighAccuracy: boolean, timeout: number): Promise<Coords> {
  return new Promise((resolve, reject) => {
    const g = (typeof navigator !== 'undefined' && navigator.geolocation) || null;
    if (!g) { reject(new Error('navigator.geolocation unavailable')); return; }
    g.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      (e) => reject(Object.assign(new Error(e?.message || 'web geolocation error'), { code: e?.code })),
      { enableHighAccuracy, timeout, maximumAge: 600000 },
    );
  });
}

/** watchPosition-based fix — far more reliable than a single getCurrentPosition
 *  on many Android devices, because it resolves on the FIRST update from any
 *  provider (GPS or network) instead of demanding one synchronous fix. */
function watchOnce(timeoutMs: number, enableHighAccuracy: boolean): Promise<Coords> {
  return new Promise((resolve, reject) => {
    let watchId: string | null = null;
    let settled = false;
    const finish = async (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (watchId) { try { await Geolocation.clearWatch({ id: watchId }); } catch { /* ignore */ } }
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('timeout'))), timeoutMs);

    Geolocation.watchPosition({ enableHighAccuracy, timeout: timeoutMs }, (pos, err) => {
      if (settled) return;
      if (pos) {
        finish(() => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }));
      } else if (err) {
        // Keep listening until the timeout — a transient provider error early on
        // is common and the next callback often succeeds.
      }
    }).then((id) => {
      watchId = id;
      if (settled) { Geolocation.clearWatch({ id }).catch(() => {}); }
    }).catch((e) => finish(() => reject(e)));
  });
}

export async function getCurrentCoords(): Promise<Coords> {
  const platform = Capacitor.getPlatform();
  const native = Capacitor.isNativePlatform();
  if (native) {
    try {
      await requestLocationPermission();
    } catch (error) {
      if (error instanceof LocationError) throw error;
      const details = error instanceof Error ? error.message : String(error);
      const reason = /denied|restricted/i.test(details) ? 'denied' : 'unavailable';
      throw new LocationError(reason, details);
    }
  }

  const strategies: Array<{ name: string; fn: () => Promise<Coords> }> = [];
  if (platform === 'android') {
    // System LocationManager first — works without Play Services and returns
    // cached last-known instantly, or waits up to 20 s for a fresh fix.
    strategies.push({ name: 'native-lm', fn: () => AppBlocker.getDeviceLocation() });
  }
  // Capacitor's FusedLocation — most reliable on Android when Play Services are
  // available. Try low-accuracy first (fast network fix), then high-accuracy GPS.
  if (native) {
    strategies.push(
      { name: 'plugin-net', fn: () => getOnce({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }) },
    );
  }
  // WebView navigator.geolocation — different provider path than the plugin,
  // succeeds on devices where FusedLocation is flaky (Transsion/Redmi etc.).
  // Always try both regardless of whether permission is fine or coarse.
  strategies.push(
    { name: 'browser-net', fn: () => webGeo(false, 12000) },
    { name: 'browser-gps', fn: () => webGeo(true, 20000) },
  );
  if (native) {
    // watchPosition is far more reliable than a one-shot call: it resolves on
    // the FIRST update from any provider. Two passes — 40 s and 50 s — give the
    // GPS radio enough time for a cold-start fix on slow/mid-range devices.
    strategies.push(
      { name: 'plugin-watch', fn: () => watchOnce(40000, true) },
      { name: 'plugin-watch-long', fn: () => watchOnce(50000, true) },
    );
  }

  const log = [`native=${native} platform=${platform}`];
  let lastMessage = '';
  let lastCode: number | undefined;
  for (const strategy of strategies) {
    try {
      const coords = await strategy.fn();
      log.push(`${strategy.name}: OK`);
      return coords;
    } catch (error: any) {
      lastMessage = String(error?.message || 'error');
      lastCode = error?.code;
      log.push(`${strategy.name}: ${lastCode != null ? `code${lastCode} ` : ''}${lastMessage.slice(0, 70)}`);
      if (lastCode === 1 || /permission[ -].*denied|denied.*permission/i.test(lastMessage)) {
        throw new LocationError('denied',
          'Location permission was blocked by the system. Tap "App permission" and set Location to Allow.',
          log.join('\n'));
      }
    }
  }

  const reason = /time/i.test(lastMessage) ? 'timeout' : 'unavailable';
  const hint = reason === 'timeout'
    ? 'GPS timed out. Step outdoors or near a window and retry.'
    : 'Could not get a location fix. Turn on device Location (GPS) — swipe down and enable the Location tile — then retry. If indoors, step near a window.';
  throw new LocationError(reason, hint, log.join('\n'));
}
