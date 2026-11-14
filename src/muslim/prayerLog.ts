// Shared store for "which prayers were marked prayed" on a given day.
// Backed by localStorage key `m360_prayed_<YYYY-MM-DD>` (an array of prayer
// keys) for the lightweight readers (Profile tile, prayer-times checkboxes).
// Every write also emits 'm360:prayed' with { ymd, prayer, status }; App listens
// and mirrors it into AppState (salahLog / salahMissed / qada) so the Salah
// tracker, daily "pray 5" goal, win engine and PDF report all stay in sync.

export type PrayerStatus = 'prayed' | 'missed' | null;
export const FARD_PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const;
export type FardPrayer = typeof FARD_PRAYERS[number];

const keyFor = (ymd: string) => `m360_prayed_${ymd}`;

export function todayYmd(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function getPrayed(ymd: string): string[] {
  try {
    const arr = JSON.parse(localStorage.getItem(keyFor(ymd)) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

export function isPrayed(ymd: string, prayer: string): boolean {
  return getPrayed(ymd).includes(prayer);
}

export function countPrayed(ymd: string): number {
  return getPrayed(ymd).filter((k) => k !== 'sunrise').length;
}

function writePrayedSet(ymd: string, prayer: string, on: boolean): void {
  const cur = new Set(getPrayed(ymd));
  if (on) cur.add(prayer); else cur.delete(prayer);
  try { localStorage.setItem(keyFor(ymd), JSON.stringify([...cur])); } catch { /* quota — AppState copy still updates */ }
}

/** Record a prayer as prayed, missed, or clear it — the one write path for every tracker. */
export function setPrayerStatus(ymd: string, prayer: string, status: PrayerStatus): void {
  writePrayedSet(ymd, prayer, status === 'prayed');
  try { window.dispatchEvent(new CustomEvent('m360:prayed', { detail: { ymd, prayer, status } })); } catch { /* ignore */ }
}

export type PrayerHow = 'jamaah' | 'ontime' | 'late';

/** Record how a prayed prayer was prayed (asked right after "Yes, I prayed"). */
export function setPrayerHow(ymd: string, prayer: string, how: PrayerHow): void {
  try { window.dispatchEvent(new CustomEvent('m360:prayedHow', { detail: { ymd, prayer, how } })); } catch { /* ignore */ }
}

export function setPrayed(ymd: string, prayer: string, on: boolean): void {
  setPrayerStatus(ymd, prayer, on ? 'prayed' : null);
}

/** Copy the localStorage prayed-sets for the last `days` days so older data from either store merges. */
export function readPrayedHistory(days = 120): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  const d = new Date();
  for (let i = 0; i < days; i++) {
    const k = todayYmd(d);
    const arr = getPrayed(k);
    if (arr.length) out[k] = arr;
    d.setDate(d.getDate() - 1);
  }
  return out;
}

export function syncPrayedSetFromLog(ymd: string, prayedKeys: string[]): void {
  const cur = new Set(getPrayed(ymd));
  let changed = false;
  for (const k of prayedKeys) if (!cur.has(k)) { cur.add(k); changed = true; }
  if (changed) { try { localStorage.setItem(keyFor(ymd), JSON.stringify([...cur])); } catch { /* ignore */ } }
}
