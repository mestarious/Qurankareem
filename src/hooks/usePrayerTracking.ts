import { useEffect } from 'react';
import type { AppState } from '../types';
import { FARD_PRAYERS, type FardPrayer, type PrayerHow, type PrayerStatus, readPrayedHistory, syncPrayedSetFromLog } from '../muslim/prayerLog';

type DayMap = Record<string, Partial<Record<FardPrayer, boolean>>>;

/**
 * Mirrors every prayer write ('m360:prayed' from the check-in popup, the
 * notification buttons, the prayer-times checkboxes and the Salah tracker) into
 * AppState: salahLog (prayed), salahMissed (answered "No") and qada (a missed
 * fard prayer is owed once; un-missing it pays the owed one back).
 */
export function usePrayerTracking(setState: React.Dispatch<React.SetStateAction<AppState>>) {
  // One-time merge: the two prayer stores used to be written separately, so
  // bring any prayer marked in either one into both.
  useEffect(() => {
    const history = readPrayedHistory(120);
    setState(prev => {
      const m: any = prev.muslim || {};
      const log: DayMap = { ...(m.salahLog || {}) };
      let changed = false;
      for (const [ymd, keys] of Object.entries(history)) {
        const day = { ...(log[ymd] || {}) };
        for (const k of keys) {
          if ((FARD_PRAYERS as readonly string[]).includes(k) && !day[k as FardPrayer]) {
            day[k as FardPrayer] = true; changed = true;
          }
        }
        log[ymd] = day;
      }
      for (const [ymd, day] of Object.entries(log)) {
        syncPrayedSetFromLog(ymd, Object.keys(day).filter(k => day[k as FardPrayer]));
      }
      return changed ? { ...prev, muslim: { ...m, salahLog: log } } : prev;
    });
  }, []);

  useEffect(() => {
    const onPrayed = (ev: Event) => {
      const { ymd, prayer, status } = ((ev as CustomEvent).detail || {}) as { ymd?: string; prayer?: string; status?: PrayerStatus };
      if (!ymd || !prayer || status === undefined) return;
      if (!(FARD_PRAYERS as readonly string[]).includes(prayer)) return;
      const p = prayer as FardPrayer;
      setState(prev => {
        const m: any = prev.muslim || {};
        const log: DayMap = m.salahLog || {};
        const missedLog: DayMap = m.salahMissed || {};
        const wasMissed = !!missedLog[ymd]?.[p];
        const nowMissed = status === 'missed';
        const nowPrayed = status === 'prayed';
        if (!!log[ymd]?.[p] === nowPrayed && wasMissed === nowMissed) return prev;

        const qada = { ...(m.qada || {}) };
        if (nowMissed && !wasMissed) qada[p] = (qada[p] || 0) + 1;
        if (!nowMissed && wasMissed) qada[p] = Math.max(0, (qada[p] || 0) - 1);

        const askLater = { ...(m.salahAskLater || {}) };
        delete askLater[`${ymd}:${p}`];

        // "How" only describes a prayer that was prayed.
        let salahHow = m.salahHow;
        if (!nowPrayed && salahHow?.[ymd]?.[p]) {
          const day = { ...salahHow[ymd] };
          delete day[p];
          salahHow = { ...salahHow, [ymd]: day };
        }

        return {
          ...prev,
          muslim: {
            ...m,
            salahLog:    { ...log,       [ymd]: { ...(log[ymd] || {}),       [p]: nowPrayed } },
            salahMissed: { ...missedLog, [ymd]: { ...(missedLog[ymd] || {}), [p]: nowMissed } },
            salahAskLater: askLater,
            salahHow,
            qada,
          },
        };
      });
    };
    const onHow = (ev: Event) => {
      const { ymd, prayer, how } = ((ev as CustomEvent).detail || {}) as { ymd?: string; prayer?: string; how?: PrayerHow };
      if (!ymd || !how || !(FARD_PRAYERS as readonly string[]).includes(prayer || '')) return;
      setState(prev => {
        const m: any = prev.muslim || {};
        const all = m.salahHow || {};
        return { ...prev, muslim: { ...m, salahHow: { ...all, [ymd]: { ...(all[ymd] || {}), [prayer as FardPrayer]: how } } } };
      });
    };
    window.addEventListener('m360:prayed', onPrayed);
    window.addEventListener('m360:prayedHow', onHow);
    return () => {
      window.removeEventListener('m360:prayed', onPrayed);
      window.removeEventListener('m360:prayedHow', onHow);
    };
  }, []);
}
