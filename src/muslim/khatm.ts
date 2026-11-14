// Khatm planner: finish the whole Mushaf by a chosen date. Progress comes from
// the reading log (Mushaf pages + reader ayahs converted to pages).
import type { MuslimState } from '../types';
import { quranPagesOn } from '../hooks/useQuranLog';
import { todayYmd } from './prayerLog';

export const MUSHAF_PAGES = 604;
const DAY_MS = 86_400_000;

const dateOf = (ymd: string) => new Date(`${ymd}T12:00:00`);
export const daysBetween = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / DAY_MS);
export const addDays = (ymd: string, n: number) => todayYmd(new Date(dateOf(ymd).getTime() + n * DAY_MS));

export interface KhatmStatus {
  total: number;
  read: number;          // pages read so far, including any starting page
  readToday: number;
  todayTarget: number;   // pages to read today to stay on plan
  daysLeft: number;      // including today
  behind: number;        // pages behind the plan as of yesterday (0 when on pace)
  ahead: number;
  onPace: boolean;
  overdue: boolean;      // the finish date passed before finishing
  done: boolean;
}

export function khatmStatus(m: MuslimState | undefined, now = new Date()): KhatmStatus | null {
  const k = m?.khatm;
  if (!k?.startYmd || !k.targetYmd) return null;
  const today = todayYmd(now);
  const total = MUSHAF_PAGES;

  let read = Math.max(0, Math.min(total, k.startPage || 0));
  let readToday = 0;
  const span = Math.max(0, daysBetween(k.startYmd, today));
  for (let i = 0; i <= span; i++) {
    const d = addDays(k.startYmd, i);
    const p = quranPagesOn(m, d);
    read += p;
    if (d === today) readToday = p;
  }
  read = Math.min(total, read);

  const planDays = Math.max(1, daysBetween(k.startYmd, k.targetYmd) + 1);
  const elapsedBeforeToday = Math.min(planDays, Math.max(0, daysBetween(k.startYmd, today)));
  const startPages = Math.max(0, Math.min(total, k.startPage || 0));
  const plannedByYesterday = startPages + ((total - startPages) * elapsedBeforeToday) / planDays;
  const readBeforeToday = read - readToday;
  const daysLeft = Math.max(1, daysBetween(today, k.targetYmd) + 1);
  const todayTarget = Math.max(0, Math.ceil((total - readBeforeToday) / daysLeft));
  const gap = plannedByYesterday - readBeforeToday;

  return {
    total, read, readToday, todayTarget, daysLeft,
    behind: Math.max(0, Math.ceil(gap)),
    ahead: Math.max(0, Math.floor(-gap)),
    onPace: gap < 1,
    overdue: today > k.targetYmd && read < total,
    done: read >= total,
  };
}
