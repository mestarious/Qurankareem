import { useEffect, useRef } from 'react';

// Quran readers don't hold AppState, so they announce reading with an event and
// usePrayerTracking/useQuranLog in App records it into muslim.quranReadLog.
export interface QuranReadEvent { surah?: number; ayahs?: number[]; page?: string; pages?: string[]; listened?: number }

export function logQuranRead(detail: QuranReadEvent): void {
  try { window.dispatchEvent(new CustomEvent('m360:quran', { detail })); } catch { /* ignore */ }
}

/** Record several Mushaf pages as read at once (e.g. the span marked read). */
export function logQuranReadPages(pages: string[]): void {
  if (pages.length) logQuranRead({ pages });
}

// A page counts once it has been on screen this long — enough to tell reading
// from flicking past pages to find a place.
const PAGE_SEEN_MS = 3_000;

// Last finished reading session, picked up by the Khatm planner when you return.
let lastSession: { pages: number; at: number } | null = null;
/** Returns (once) the session that ended in the last few seconds, if any. */
export function takeLastSession(): { pages: number } | null {
  const s = lastSession;
  lastSession = null;
  return s && Date.now() - s.at < 15_000 ? s : null;
}

/**
 * Reading session for a Mushaf, from opening it to closing it: every page you
 * swipe to and stay on for a few seconds is counted as read (introduction pages
 * excluded). On close, 'm360:quranSession' reports how many pages this session
 * added, for the "You read N pages" summary.
 */
export function usePageDwell(editionId: string, page: number, active: boolean, introEnd = 0): void {
  const counted = useRef<Set<number>>(new Set());
  const cur = useRef<{ page: number; since: number } | null>(null);

  const settle = (now: number) => {
    const c = cur.current;
    if (!c || c.page <= introEnd || counted.current.has(c.page)) return;
    if (now - c.since >= PAGE_SEEN_MS) {
      counted.current.add(c.page);
      logQuranRead({ page: `${editionId}:${c.page}` });
    }
  };

  // Page changed: settle the one we're leaving, start timing the new one.
  useEffect(() => {
    if (!active || !page) return;
    const now = Date.now();
    settle(now);
    cur.current = { page, since: now };
    // Staying on the last page you read still counts, even without swiping on.
    const id = setTimeout(() => settle(Date.now()), PAGE_SEEN_MS + 50);
    return () => clearTimeout(id);
  }, [editionId, page, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reader closed: settle the open page and report the session.
  useEffect(() => () => {
    settle(Date.now());
    const n = counted.current.size;
    if (n > 0) {
      lastSession = { pages: n, at: Date.now() };
      try { window.dispatchEvent(new CustomEvent('m360:quranSession', { detail: { pages: n } })); } catch { /* ignore */ }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}
