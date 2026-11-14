// Cross-platform location fetch. @capacitor/geolocation resolves to the native
// CLLocationManager on iOS, FusedLocation on Android, and navigator.geolocation
// on web — one call, three platforms.
//
// The permission request here is deliberately explicit and NEVER swallowed: on a
// fresh install we must actively pop the native "Allow location?" dialog before
// asking for a fix, otherwise getCurrentPosition just fails silently and the user
// sees "Could not get location" without ever being prompted.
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

// Latch: set once we've ever obtained a real fix, meaning the OS permission is
// genuinely granted. After that we NEVER pop the permission dialog again — some
// ROMs (Redmi/Transsion) keep reporting a wrong "not granted" from the plugin's
// permission check, which was making the "Allow location?" dialog reappear on
// every prayer-time refresh. Persisted so it survives app restarts.
const GRANTED_KEY = 'muslim_loc_granted';

function permAlreadyGranted(): boolean {
  try { return localStorage.getItem(GRANTED_KEY) === '1'; } catch { return false; }
}
function markPermGranted(): void {
  try { localStorage.setItem(GRANTED_KEY, '1'); } catch { /* ignore */ }
}

/** Best-effort permission nudge. Requests the OS permission so the dialog can
 *  appear on a fresh install — but NEVER throws and NEVER blocks. Once we've had
 *  a successful fix (latch set) we skip the request entirely so the dialog never
 *  reappears; if permission was truly revoked the fetch below simply fails and
 *  the UI routes the user to Settings. We always go on to try a real fix. */
async function requestPermissionBestEffort(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  if (permAlreadyGranted()) return; // asked & granted before — don't prompt again
  try {
    const status = await Geolocation.checkPermissions();
    if (status.location !== 'granted' && status.coarseLocation !== 'granted') {
      await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
    }
  } catch {
    /* ignore — the plugin's permission check is unreliable on some ROMs */
  }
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
function watchOnce(timeoutMs: number): Promise<Coords> {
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

    Geolocation.watchPosition({ enableHighAccuracy: true, timeout: timeoutMs }, (pos, err) => {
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
  // Nudge the OS permission (shows the dialog on a fresh install) but never let
  // the plugin's permission opinion abort us — on some ROMs it wrongly reports
  // "not granted" even when it is. We ALWAYS proceed to try a real fix.
  await requestPermissionBestEffort();

  // The browser's navigator.geolocation is tried FIRST — it's the exact path a
  // plain web app uses and works on devices where the Capacitor plugin's
  // permission check or fused-location call is broken. First success wins.
  const strategies: Array<{ name: string; fn: () => Promise<Coords> }> = [
    // Native Android LocationManager — the system API Maps uses; works without
    // Play Services and with the real OS permission check. Best chance of success.
    { name: 'native-lm',   fn: () => AppBlocker.getDeviceLocation() },
    { name: 'browser-net', fn: () => webGeo(false, 12000) },
    { name: 'browser-gps', fn: () => webGeo(true, 20000) },
    { name: 'plugin-net',  fn: () => getOnce({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }) },
    { name: 'plugin-watch', fn: () => watchOnce(20000) },
  ];

  // On-screen diagnostics so we can SEE which method fails and why.
  const hasNav = typeof navigator !== 'undefined' && !!navigator.geolocation;
  const log: string[] = [`native=${Capacitor.isNativePlatform()} nav.geo=${hasNav}`];

  let lastErr: any = null;
  let everDenied = false; // only true if a fix actually reported PERMISSION_DENIED
  for (const s of strategies) {
    try {
      const c = await s.fn();
      log.push(`${s.name}: OK`);
      markPermGranted(); // a real fix succeeded → permission is genuinely granted
      return c;
    } catch (e: any) {
      lastErr = e;
      if (e?.code === 1) everDenied = true; // navigator.geolocation PERMISSION_DENIED
      const code = e?.code != null ? `code${e.code} ` : '';
      log.push(`${s.name}: ${code}${(e?.message || 'error').slice(0, 70)}`);
    }
  }

  // Every provider failed. Classify honestly: only call it 'denied' if a real
  // fix attempt reported a permission denial — otherwise it's the device
  // Location service being off or simply no fix available.
  const msg: string = lastErr?.message || '';
  const reason: LocationFailReason = everDenied
    ? 'denied'
    : /time/i.test(msg) ? 'timeout' : 'unavailable';
  throw new LocationError(
    reason,
    reason === 'denied'
      ? 'Location permission was blocked by the system. Tap "App permission" and set Location to Allow.'
      : 'Could not get a location fix. Turn on device Location (GPS) — swipe down and enable the Location tile — then retry. If indoors, step near a window.',
    log.join('\n'),
  );
}
