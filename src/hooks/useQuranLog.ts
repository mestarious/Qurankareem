import { useEffect } from 'react';
import type { AppState } from '../types';
import type { QuranReadEvent } from '../muslim/quranLog';
import { todayYmd } from '../muslim/prayerLog';

/** Records 'm360:quran' events from the readers into muslim.quranReadLog + quranLastRead. */
export function useQuranLog(setState: React.Dispatch<React.SetStateAction<AppState>>) {
  useEffect(() => {
    const onRead = (ev: Event) => {
      const d = ((ev as CustomEvent).detail || {}) as QuranReadEvent;
      const ymd = todayYmd();
      setState(prev => {
        const m: any = prev.muslim || {};
        const log = m.quranReadLog || {};
        const day = log[ymd] || {};
        let next = day;
        let changed = false;

        if (d.surah && d.ayahs?.length) {
          const key = String(d.surah);
          const have: number[] = day.read?.[key] || [];
          const add = d.ayahs.filter(a => !have.includes(a));
          if (add.length) {
            next = { ...next, read: { ...(next.read || {}), [key]: [...have, ...add].sort((a, b) => a - b) } };
            changed = true;
          }
        }
        if (d.page && !(day.pages || []).includes(d.page)) {
          next = { ...next, pages: [...(next.pages || []), d.page] };
          changed = true;
        }
        if (d.pages?.length) {
          const have = new Set<string>(next.pages || []);
          const add = d.pages.filter(p => !have.has(p));
          if (add.length) {
            next = { ...next, pages: [...(next.pages || []), ...add] };
            changed = true;
          }
        }
        if (d.listened && !(day.listened || []).includes(d.listened)) {
          next = { ...next, listened: [...(next.listened || []), d.listened] };
          changed = true;
        }
        if (!changed) return prev;

        const lastAyah = d.surah && d.ayahs?.length ? { surah: d.surah, ayah: Math.max(...d.ayahs) } : m.quranLastRead;
        return { ...prev, muslim: { ...m, quranReadLog: { ...log, [ymd]: next }, quranLastRead: lastAyah ?? null } };
      });
    };
    window.addEventListener('m360:quran', onRead);
    return () => window.removeEventListener('m360:quran', onRead);
  }, []);
}

export function quranReadToday(m: any, ymd: string): boolean {
  const day = m?.quranReadLog?.[ymd];
  return !!day && (Object.keys(day.read || {}).length > 0 || (day.pages || []).length > 0 || (day.listened || []).length > 0);
}

const AYAHS_PER_PAGE = 10; // 6236 ayahs over 604 Madani pages

/** Approximate pages read on a day: Mushaf pages + reader ayahs converted to pages. */
export function quranPagesOn(m: any, ymd: string): number {
  const day = m?.quranReadLog?.[ymd];
  if (!day) return 0;
  const ayahs = Object.values(day.read || {}).reduce((s: number, a: any) => s + (a as number[]).length, 0);
  return (day.pages || []).length + Math.round(ayahs / AYAHS_PER_PAGE);
}

/** Total Mushaf pages read across all days (for the Profile 'Quran' stat). */
export function quranPagesTotal(m: any): number {
  const log = m?.quranReadLog || {};
  return Object.keys(log).reduce((sum: number, ymd: string) => sum + quranPagesOn(m, ymd), 0);
}
