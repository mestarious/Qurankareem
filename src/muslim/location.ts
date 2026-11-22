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
  let precise = false;
  if (native) {
    try {
      precise = await requestLocationPermission();
    } catch (error) {
      if (error instanceof LocationError) throw error;
      const details = error instanceof Error ? error.message : String(error);
      const reason = /denied|restricted/i.test(details) ? 'denied' : 'unavailable';
      throw new LocationError(reason, details);
    }
  }

  const strategies: Array<{ name: string; fn: () => Promise<Coords> }> = [];
  if (platform === 'android') {
    // Use the system location manager first. It works without Play Services.
    strategies.push({ name: 'native-lm', fn: () => AppBlocker.getDeviceLocation() });
  }
  // Android WebView can ask for precise permission again after an approximate
  // grant, so only use its fallback when precise permission is already granted.
  if (!native || (platform === 'android' && precise)) {
    strategies.push(
      { name: 'browser-net', fn: () => webGeo(false, 12000) },
      { name: 'browser-gps', fn: () => webGeo(true, 20000) },
    );
  }
  if (native) {
    strategies.push(
      { name: 'plugin-net', fn: () => getOnce({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }) },
      { name: 'plugin-watch', fn: () => watchOnce(20000, precise) },
    );
  }

  const log = [`native=${native}`];
  let lastMessage = '';
  for (const strategy of strategies) {
    try {
      return await strategy.fn();
    } catch (error: any) {
      lastMessage = String(error?.message || 'error');
      log.push(`${strategy.name}: ${lastMessage.slice(0, 70)}`);
      if (error?.code === 1 || /permission[ -].*denied|denied.*permission/i.test(lastMessage)) {
        throw new LocationError('denied', 'Location permission was denied.', log.join('\n'));
      }
    }
  }

  throw new LocationError(
    /time/i.test(lastMessage) ? 'timeout' : 'unavailable',
    'Could not get a location fix. Turn on device Location (GPS) and retry.',
    log.join('\n'),
  );
}
