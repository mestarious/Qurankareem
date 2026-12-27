// Prayer-time + Qibla engine. Pure TypeScript on top of adhan-js so it runs
// identically offline on Android, iOS and web — no native code, no network.
import {
  Coordinates,
  CalculationMethod,
  PrayerTimes,
  Madhab,
  HighLatitudeRule,
  Qibla,
  SunnahTimes,
  type CalculationParameters,
} from 'adhan';
import type { MuslimState } from '../types';

export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const PRAYER_ORDER: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const PRAYER_LABELS: Record<PrayerKey, { en: string; ar: string }> = {
  fajr:    { en: 'Fajr',    ar: 'الفجر' },
  sunrise: { en: 'Sunrise', ar: 'الشروق' },
  dhuhr:   { en: 'Dhuhr',   ar: 'الظهر' },
  asr:     { en: 'Asr',     ar: 'العصر' },
  maghrib: { en: 'Maghrib', ar: 'المغرب' },
  isha:    { en: 'Isha',    ar: 'العشاء' },
};

// Prayers that get an adhan reminder (sunrise is informational only).
export const REMINDER_PRAYERS: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

type MethodFactory = () => CalculationParameters;

export const CALC_METHODS: { key: string; label: string; make: MethodFactory }[] = [
  { key: 'UmmAlQura',          label: 'Umm al-Qura (Makkah)',      make: () => CalculationMethod.UmmAlQura() },
  { key: 'MuslimWorldLeague',  label: 'Muslim World League',        make: () => CalculationMethod.MuslimWorldLeague() },
  { key: 'Egyptian',           label: 'Egyptian General Authority', make: () => CalculationMethod.Egyptian() },
  { key: 'Karachi',            label: 'University of Karachi',       make: () => CalculationMethod.Karachi() },
  { key: 'NorthAmerica',       label: 'ISNA (North America)',        make: () => CalculationMethod.NorthAmerica() },
  { key: 'Dubai',              label: 'Dubai',                       make: () => CalculationMethod.Dubai() },
  { key: 'Qatar',              label: 'Qatar',                       make: () => CalculationMethod.Qatar() },
  { key: 'Kuwait',             label: 'Kuwait',                      make: () => CalculationMethod.Kuwait() },
  { key: 'Singapore',          label: 'Singapore',                   make: () => CalculationMethod.Singapore() },
  { key: 'Turkey',             label: 'Turkey (Diyanet)',            make: () => CalculationMethod.Turkey() },
  { key: 'Tehran',             label: 'Tehran',                      make: () => CalculationMethod.Tehran() },
  { key: 'MoonsightingCommittee', label: 'Moonsighting Committee',   make: () => CalculationMethod.MoonsightingCommittee() },
];

export function methodLabel(key?: string): string {
  return CALC_METHODS.find((m) => m.key === key)?.label ?? CALC_METHODS[0].label;
}

// Rough outline of Iraq as [lng, lat] points (good to ~20 km — enough to pick a
// calculation method, not a border map).
const IRAQ: [number, number][] = [
  [42.4, 37.1], [44.3, 37.3], [44.8, 37.15], [45.4, 35.9], [46.1, 35.1], [45.7, 34.6],
  [45.4, 33.9], [46.1, 33.0], [47.4, 32.4], [47.7, 31.4], [48.0, 30.5], [48.5, 29.95],
  [48.0, 29.9], [46.55, 29.1], [44.7, 29.2], [42.0, 31.1], [39.0, 32.2], [39.3, 32.35],
  [41.0, 34.4], [41.2, 34.8], [42.4, 37.1],
];

/** Ray-casting point-in-polygon test; poly is [lng, lat] points. */
function inPolygon(lat: number, lng: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Pick the calculation method + Asr madhab that the local religious authority
 * uses, from the user's coordinates. adhan-js has no country database, so we
 * match broad regional bounding boxes — the same approach the major prayer-time
 * apps use. This makes Fajr/Isha angles match the scientifically-accepted local
 * standard automatically instead of always using Umm al-Qura (Makkah), which is
 * only correct inside Saudi Arabia. Falls back to Muslim World League — the
 * global default — for anywhere not matched.
 */
export function deriveRegionDefaults(lat: number, lng: number): { calcMethod: string; madhab: 'shafi' | 'hanafi' } {
  const box = (la0: number, la1: number, ln0: number, ln1: number) =>
    lat >= la0 && lat <= la1 && lng >= ln0 && lng <= ln1;

  // Gulf states first — each has its own official method. Qatar's box sits
  // inside the UAE box's longitudes, so it must be checked before the UAE.
  if (box(24.4, 26.3, 50.6, 51.7)) return { calcMethod: 'Qatar',  madhab: 'shafi' };  // Qatar
  if (box(22.5, 26.5, 51.0, 56.6)) return { calcMethod: 'Dubai',  madhab: 'shafi' };  // UAE
  if (box(28.4, 30.2, 46.5, 48.5)) return { calcMethod: 'Kuwait', madhab: 'shafi' };  // Kuwait

  // Iraq (outline, not a box): must come before the Arabian, Turkey and Iran
  // boxes, which all overlap it. Muslim World League, the neutral default.
  if (inPolygon(lat, lng, IRAQ)) return { calcMethod: 'MuslimWorldLeague', madhab: 'shafi' };

  // Arabian Peninsula core (Saudi Arabia, Yemen, Oman, Bahrain) → Umm al-Qura.
  if (box(12.0, 32.5, 34.5, 60.0)) return { calcMethod: 'UmmAlQura', madhab: 'shafi' };

  // Turkey (Diyanet). Leave out the Caucasus to the north-east (Georgia) and
  // northern Syria below Turkey's southern border.
  if (box(35.8, 42.2, 25.5, 44.9) && !(lat > 41.3 && lng > 41.5) && !(lat < 36.9 && lng > 36.6)) {
    return { calcMethod: 'Turkey', madhab: 'hanafi' };
  }

  // Afghanistan → University of Karachi, Hanafi Asr. Checked before the Iran
  // box, which reaches into western Afghanistan (Herat). The corner cut keeps
  // Iran's Sistan (Zabol, Zahedan) with Iran.
  if (box(29.3, 38.5, 60.9, 75.0) && !(lat < 31.6 && lng < 61.75)) {
    return { calcMethod: 'Karachi', madhab: 'hanafi' };
  }

  // Iran (Tehran / Leva Institute).
  if (box(25.0, 39.8, 44.0, 63.4)) return { calcMethod: 'Tehran', madhab: 'shafi' };

  // South & Central Asia (Pakistan, India, Bangladesh, Afghanistan, Sri Lanka,
  // Nepal, Central Asian republics) → University of Karachi, Hanafi Asr.
  if (box(5.0, 45.0, 60.0, 92.5)) return { calcMethod: 'Karachi', madhab: 'hanafi' };

  // South-East Asia (Indonesia, Malaysia, Singapore, Brunei, S. Thailand).
  if (box(-11.0, 21.5, 92.5, 141.0)) return { calcMethod: 'Singapore', madhab: 'shafi' };

  // Egypt, Sudan, the Levant and North/Sub-Saharan Africa → Egyptian Authority.
  if (box(-35.0, 34.0, -18.0, 51.0)) return { calcMethod: 'Egyptian', madhab: 'shafi' };

  // North & Central America → ISNA.
  if (box(7.0, 72.0, -168.0, -52.0)) return { calcMethod: 'NorthAmerica', madhab: 'shafi' };

  // Europe (incl. UK & Russia west) → Muslim World League.
  if (box(34.0, 71.5, -11.0, 40.0)) return { calcMethod: 'MuslimWorldLeague', madhab: 'shafi' };

  // Everywhere else (rest of the world) → Muslim World League, the global default.
  return { calcMethod: 'MuslimWorldLeague', madhab: 'shafi' };
}

function paramsFor(m: MuslimState | undefined): CalculationParameters {
  const factory = CALC_METHODS.find((x) => x.key === (m?.calcMethod ?? 'UmmAlQura')) ?? CALC_METHODS[0];
  const params = factory.make();
  params.madhab = m?.madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  // High-latitude rule (far north/south) — only override the method default when
  // the user picked one explicitly.
  if (m?.highLatRule === 'middleOfNight') params.highLatitudeRule = HighLatitudeRule.MiddleOfTheNight;
  else if (m?.highLatRule === 'seventhOfNight') params.highLatitudeRule = HighLatitudeRule.SeventhOfTheNight;
  else if (m?.highLatRule === 'twilightAngle') params.highLatitudeRule = HighLatitudeRule.TwilightAngle;
  // Manual per-prayer minute corrections.
  const adj = m?.adjustments;
  if (adj) {
    params.adjustments = {
      fajr: adj.fajr ?? 0,
      sunrise: adj.sunrise ?? 0,
      dhuhr: adj.dhuhr ?? 0,
      asr: adj.asr ?? 0,
      maghrib: adj.maghrib ?? 0,
      isha: adj.isha ?? 0,
    };
  }
  return params;
}

export interface DayTimes {
  times: Record<PrayerKey, Date>;
  /** Suhoor ends at Fajr; Iftar is at Maghrib. */
  suhoorEnds: Date;
  iftar: Date;
  /** Last third of the night (for tahajjud). */
  lastThird: Date;
  /** Islamic midnight (halfway from Maghrib to Fajr) — when Isha's chosen time ends. */
  midnight: Date;
}

/**
 * Build the MuslimState patch for a freshly-obtained location. Persists the
 * coordinates and, unless the user has hand-picked a method (calcMethodAuto ===
 * false), auto-selects the region's calculation method + madhab so azan times
 * are correct without any manual tuning.
 */
export function withNewCoords(m: MuslimState | undefined, lat: number, lng: number, tz?: string, place?: string): MuslimState {
  // tz/place come from a city search; GPS passes neither, which clears any
  // previously-searched city so times fall back to the device's own timezone.
  const base: MuslimState = { ...(m || {}), coords: { lat, lng, ts: Date.now(), tz, place } };
  if (base.calcMethodAuto === false) return base; // user chose their own — respect it
  const d = deriveRegionDefaults(lat, lng);
  return { ...base, calcMethod: d.calcMethod, madhab: d.madhab, calcMethodAuto: true };
}

/** Times for the city's calendar day at `date`, plus `dayOffset` whole days. */
export function computeDay(m: MuslimState | undefined, date = new Date(), dayOffset = 0): DayTimes | null {
  const c = m?.coords;
  if (!c) return null;
  const coords = new Coordinates(c.lat, c.lng);
  const params = paramsFor(m);
  // Use the city's own calendar day when a timezone is known, so a searched
  // city in another zone shows its own day's times (not the phone's day).
  // Calendar days, not 24 h steps: a clock change would repeat or skip a day.
  const d = new Date(dateInTz(c.tz, date));
  d.setDate(d.getDate() + dayOffset);
  const pt = new PrayerTimes(coords, d, params);
  const sunnah = new SunnahTimes(pt);
  return {
    times: {
      fajr: pt.fajr,
      sunrise: pt.sunrise,
      dhuhr: pt.dhuhr,
      asr: pt.asr,
      maghrib: pt.maghrib,
      isha: pt.isha,
    },
    suhoorEnds: pt.fajr,
    iftar: pt.maghrib,
    lastThird: sunnah.lastThirdOfTheNight,
    midnight: sunnah.middleOfTheNight,
  };
}

export interface NextPrayerInfo {
  key: PrayerKey;
  at: Date;
  msUntil: number;
  /** The prayer currently in effect (last one that has passed today). */
  currentKey: PrayerKey | null;
}

/** Finds the next upcoming prayer, rolling over to tomorrow's Fajr after Isha. */
export function nextPrayer(m: MuslimState | undefined, now = new Date()): NextPrayerInfo | null {
  const today = computeDay(m, now);
  if (!today) return null;
  let current: PrayerKey | null = null;
  for (const k of PRAYER_ORDER) {
    if (today.times[k].getTime() <= now.getTime()) current = k;
    else {
      return { key: k, at: today.times[k], msUntil: today.times[k].getTime() - now.getTime(), currentKey: current };
    }
  }
  // After Isha → tomorrow's Fajr.
  const tomorrow = computeDay(m, now, 1);
  if (!tomorrow) return null;
  return {
    key: 'fajr',
    at: tomorrow.times.fajr,
    msUntil: tomorrow.times.fajr.getTime() - now.getTime(),
    currentKey: 'isha',
  };
}

/** Great-circle bearing from the user's coords to the Kaaba, in degrees from true north. */
export function qiblaDirection(m: MuslimState | undefined): number | null {
  const c = m?.coords;
  if (!c) return null;
  return Qibla(new Coordinates(c.lat, c.lng));
}

export const KAABA = { lat: 21.4225, lng: 39.8262 };

export function fmtTime(d: Date, lang: 'en' | 'ar' = 'en', tz?: string): string {
  return d.toLocaleTimeString(lang === 'ar' ? 'ar' : 'en-US',
    { hour: 'numeric', minute: '2-digit', ...(tz ? { timeZone: tz } : {}) });
}

/** The current Y/M/D in the given IANA timezone, as a Date whose LOCAL date
 *  matches that — so the adhan library computes the city's day, not the phone's. */
export function dateInTz(tz: string | undefined, now = new Date()): Date {
  if (!tz) return now;
  try {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const g = (t: string) => Number(p.find(x => x.type === t)?.value);
    return new Date(g('year'), g('month') - 1, g('day'), 12, 0, 0); // noon avoids DST edge
  } catch { return now; }
}

export function fmtCountdown(ms: number): string {
  if (ms < 0) ms = 0;
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return h > 0
    ? `${h}h ${String(mm).padStart(2, '0')}m`
    : `${mm}m ${String(ss).padStart(2, '0')}s`;
}
