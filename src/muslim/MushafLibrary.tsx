// Downloadable page-image mushaf editions (15-line Madani, 16-line Indo-Pak…).
//
// The app ships only the lightweight per-ayah text reader. The "real" printed
// mushaf editions — where every page is professionally typeset to exactly 15 or
// 16 justified lines — are page-IMAGE sets that are far too large to bundle, so
// the user downloads them once after install and they are then cached offline
// in IndexedDB.
//
// ┌─────────────────────────────────────────────────────────────────────────┐
// │  TO ENABLE AN EDITION: paste its page-image link into `urlTemplate`.      │
// │  Use {page} for the raw page number and {page3} for a 3-digit zero-padded │
// │  number, e.g.  https://your-host.com/madani15/{page3}.png                 │
// │  -> page 4 becomes  https://your-host.com/madani15/004.png                │
// │  The host must serve the images publicly (a CORS-enabled static host or   │
// │  GitHub/jsDelivr works; on Android the native HTTP layer bypasses CORS).  │
// └─────────────────────────────────────────────────────────────────────────┘
import React, { useEffect, useRef, useState } from 'react';
import { usePageDwell } from './quranLog';
import { Capacitor } from '@capacitor/core';
import { CapacitorHttp } from '@capacitor/core';
import { Icon } from '../components/Icons';

const GREEN = '#059B52';
const GOLD = '#FAC775';

export interface MushafEdition {
  id: string;
  nameEn: string;
  nameAr: string;
  descEn: string;
  descAr: string;
  lines: 15 | 16;
  pages: number;
  /** Page-image URL template — see the header note. Empty = not yet configured. */
  urlTemplate: string;
}

export const MUSHAF_EDITIONS: MushafEdition[] = [
  {
    id: 'madani15',
    nameEn: 'Madani Mushaf', nameAr: 'المصحف المدني',
    descEn: '15 lines per page · King Fahd layout', descAr: '١٥ سطراً في الصفحة · بترتيب مجمع الملك فهد',
    lines: 15, pages: 604,
    // 👉 Paste the 15-line page-image link here, e.g. 'https://host/madani15/{page3}.png'
    urlTemplate: '',
  },
  {
    id: 'indopak16',
    nameEn: 'Indo-Pak Mushaf', nameAr: 'المصحف الهندي الباكستاني',
    descEn: '16 lines per page · Taj company style', descAr: '١٦ سطراً في الصفحة · بأسلوب تاج',
    lines: 16, pages: 548,
    // 👉 Paste the 16-line page-image link here, e.g. 'https://host/indopak16/{page3}.png'
    urlTemplate: '',
  },
];

// ── URL + fetch helpers ──────────────────────────────────────────────────────
function pageUrl(edition: MushafEdition, page: number): string {
  return edition.urlTemplate
    .replace(/\{page3\}/g, String(page).padStart(3, '0'))
    .replace(/\{page\}/g, String(page));
}

/** Fetch a page image as a Blob. Uses native HTTP on device (bypasses CORS),
 *  plain fetch on web. */
async function fetchImageBlob(url: string): Promise<Blob> {
  if (Capacitor.isNativePlatform()) {
    const res: any = await CapacitorHttp.get({ url, responseType: 'blob' });
    const b64: string = typeof res.data === 'string' ? res.data : '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const type = res.headers?.['Content-Type'] || res.headers?.['content-type'] || 'image/png';
    return new Blob([bytes], { type });
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.blob();
}

// ── IndexedDB blob store ─────────────────────────────────────────────────────
const DB_NAME = 'qa-mushaf';
const STORE = 'pages';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbPut(key: string, val: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(val, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
async function idbGet(key: string): Promise<Blob | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const rq = tx.objectStore(STORE).get(key);
    rq.onsuccess = () => { db.close(); resolve(rq.result as Blob | undefined); };
    rq.onerror = () => { db.close(); reject(rq.error); };
  });
}
async function idbClearEdition(editionId: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const rq = store.getAllKeys();
    rq.onsuccess = () => {
      (rq.result as IDBValidKey[])
        .filter((k) => typeof k === 'string' && (k as string).startsWith(editionId + '/'))
        .forEach((k) => store.delete(k));
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}
const key = (editionId: string, page: number) => `${editionId}/${page}`;
const countKey = (editionId: string) => `mushaf:${editionId}:count`;

// ── Reader (download manager + page viewer) ─────────────────────────────────
export const MushafReader: React.FC<{
  edition: MushafEdition;
  lang: 'en' | 'ar';
  onBack: () => void;
}> = ({ edition, lang, onBack }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const configured = edition.urlTemplate.trim().length > 0;

  const [installed, setInstalled] = useState<number>(() =>
    Number(localStorage.getItem(countKey(edition.id)) || 0));
  const [downloading, setDownloading] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef(false);

  const isInstalled = installed >= edition.pages;

  // ── Download (resumable: skips pages already stored) ──
  const startDownload = async () => {
    if (!configured) return;
    setError(null);
    setDownloading(true);
    cancelRef.current = false;
    let have = 0;
    try {
      for (let p = 1; p <= edition.pages; p++) {
        if (cancelRef.current) break;
        const k = key(edition.id, p);
        const existing = await idbGet(k);
        if (!existing) {
          const blob = await fetchImageBlob(pageUrl(edition, p));
          await idbPut(k, blob);
        }
        have = p;
        setDone(p);
        localStorage.setItem(countKey(edition.id), String(p));
        setInstalled(p);
      }
      if (!cancelRef.current && have >= edition.pages) {
        localStorage.setItem(countKey(edition.id), String(edition.pages));
        setInstalled(edition.pages);
      }
    } catch (e: any) {
      setError(
        A(`تعذّر التنزيل عند الصفحة ${have + 1}. تحقق من الاتصال والرابط ثم أعد المحاولة.`,
          `Download failed at page ${have + 1}. Check your connection and the link, then retry.`),
      );
    } finally {
      setDownloading(false);
    }
  };

  const cancelDownload = () => { cancelRef.current = true; };

  const remove = async () => {
    await idbClearEdition(edition.id);
    localStorage.removeItem(countKey(edition.id));
    setInstalled(0);
    setDone(0);
  };

  const header = (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
      borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
      <button onClick={onBack} style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 12, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', flexShrink: 0 }}>
        <Icon name="arrow-left" sz={18} col="rgba(255,255,255,0.85)" />
      </button>
      <div style={{ flex: 1 }}>
        <div style={{ color: '#fff', fontWeight: 800, fontSize: 16 }}>{lang === 'ar' ? edition.nameAr : edition.nameEn}</div>
        <div style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>
          {edition.lines} {A('سطراً · الصفحة', 'lines · page')} · {edition.pages} {A('صفحة', 'pages')}
        </div>
      </div>
      {isInstalled && (
        <button onClick={remove} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 4,
          fontSize: 16, opacity: .6 }} aria-label="Delete download" title={A('حذف', 'Delete')}>
          🗑
        </button>
      )}
    </div>
  );

  if (isInstalled) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        {header}
        <MushafViewer edition={edition} lang={lang} />
      </div>
    );
  }

  // ── Not installed → download / configure screen ──
  const pct = edition.pages ? Math.round((done / edition.pages) * 100) : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {header}
      <div style={{ flex: 1, overflowY: 'auto', padding: '24px 20px 40px', textAlign: 'center' }}>
        <div style={{ fontSize: 56, marginBottom: 12 }}>📖</div>
        <div style={{ color: '#fff', fontWeight: 900, fontSize: 20, marginBottom: 6 }}>
          {lang === 'ar' ? edition.nameAr : edition.nameEn}
        </div>
        <div style={{ color: 'rgba(255,255,255,.55)', fontSize: 13, lineHeight: 1.6, marginBottom: 24, maxWidth: 300, margin: '0 auto 24px' }}>
          {lang === 'ar' ? edition.descAr : edition.descEn}
        </div>

        {!configured ? (
          <div style={{ background: 'rgba(250,199,117,.08)', border: `1px solid ${GOLD}40`, borderRadius: 16,
            padding: '16px 18px', textAlign: 'left', direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
            <div style={{ color: GOLD, fontWeight: 800, fontSize: 13, marginBottom: 8 }}>
              {A('لم يُضبط رابط التنزيل بعد', 'Download link not set yet')}
            </div>
            <div style={{ color: 'rgba(255,255,255,.6)', fontSize: 12, lineHeight: 1.7 }}>
              {A('أضف رابط صور صفحات المصحف في ملف MushafLibrary.tsx (الحقل urlTemplate) لتفعيل التنزيل.',
                 'Add the mushaf page-image link in MushafLibrary.tsx (the urlTemplate field) to enable downloading.')}
            </div>
          </div>
        ) : downloading ? (
          <div>
            <div style={{ height: 10, borderRadius: 6, background: 'rgba(255,255,255,.08)', overflow: 'hidden', marginBottom: 10 }}>
              <div style={{ width: `${pct}%`, height: '100%', background: `linear-gradient(90deg, ${GREEN}, ${GOLD})`, transition: 'width .2s' }} />
            </div>
            <div style={{ color: '#fff', fontWeight: 800, fontSize: 14 }}>
              {A(`جارٍ التنزيل… ${done}/${edition.pages}`, `Downloading… ${done}/${edition.pages}`)} ({pct}%)
            </div>
            <button onClick={cancelDownload}
              style={{ marginTop: 16, background: 'transparent', border: '1px solid rgba(255,255,255,.15)', borderRadius: 12,
                color: 'rgba(255,255,255,.6)', padding: '10px 22px', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              {A('إيقاف', 'Pause')}
            </button>
          </div>
        ) : (
          <div>
            {installed > 0 && (
              <div style={{ color: 'rgba(255,255,255,.5)', fontSize: 12, marginBottom: 12 }}>
                {A(`تم تنزيل ${installed} من ${edition.pages} صفحة`, `${installed} of ${edition.pages} pages downloaded`)}
              </div>
            )}
            <button onClick={startDownload}
              style={{ background: GREEN, color: '#fff', border: 'none', borderRadius: 14, padding: '14px 30px',
                fontSize: 15, fontWeight: 900, cursor: 'pointer' }}>
              {installed > 0 ? A('متابعة التنزيل', 'Resume download') : A('تنزيل المصحف', 'Download mushaf')}
            </button>
            {error && <div style={{ color: '#f87171', fontSize: 12, marginTop: 14, lineHeight: 1.5 }}>{error}</div>}
            <div style={{ color: 'rgba(255,255,255,.3)', fontSize: 12, marginTop: 16, lineHeight: 1.6 }}>
              {A('يُنزَّل مرة واحدة ثم يعمل بدون إنترنت.', 'Downloaded once, then works fully offline.')}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Page-image viewer with a realistic page-curl turn ────────────────────────
// Single page, RTL (physical mushaf turns right→left: the leaf peels from the
// left and rotates around the right-hand spine). Only a small window of pages is
// held as object-URLs, so 600+ pages stay light on memory.
const MushafViewer: React.FC<{ edition: MushafEdition; lang: 'en' | 'ar' }> = ({ edition, lang }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [page, setPage] = useState<number>(() =>
    Number(localStorage.getItem(`mushaf:${edition.id}:last`) || 1));
  usePageDwell(edition.id, page, true);
  const [urls, setUrls] = useState<Record<number, string>>({});
  // Which leaf is turning right now (null = resting) — drives the turn layer's images.
  const [dir, setDir] = useState<'next' | 'prev' | null>(null);

  const turnRef  = useRef<HTMLDivElement>(null);
  const shadeRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ active: boolean; startX: number; angle: number; dir: 'next' | 'prev' | null; busy: boolean }>(
    { active: false, startX: 0, angle: 0, dir: null, busy: false });

  // Keep a window of pages [page-1 … page+2] loaded as object URLs; revoke the rest.
  useEffect(() => {
    let alive = true;
    const want = new Set<number>();
    for (let n = page - 1; n <= page + 2; n++) if (n >= 1 && n <= edition.pages) want.add(n);
    (async () => {
      for (const n of want) {
        if (urls[n]) continue;
        const b = await idbGet(key(edition.id, n));
        if (!alive || !b) continue;
        const u = URL.createObjectURL(b);
        setUrls(prev => (prev[n] ? (URL.revokeObjectURL(u), prev) : { ...prev, [n]: u }));
      }
      // Drop URLs outside the window.
      setUrls(prev => {
        let changed = false; const next: Record<number, string> = {};
        for (const k of Object.keys(prev)) {
          const n = Number(k);
          if (want.has(n)) next[n] = prev[n];
          else { URL.revokeObjectURL(prev[n]); changed = true; }
        }
        return changed ? next : prev;
      });
    })();
    localStorage.setItem(`mushaf:${edition.id}:last`, String(page));
    return () => { alive = false; };
  }, [edition.id, page]); // eslint-disable-line

  // Revoke everything on unmount.
  useEffect(() => () => { Object.values(urls).forEach(URL.revokeObjectURL); }, []); // eslint-disable-line

  const u = (n: number): string | undefined => urls[n];

  const setAngle = (a: number) => {
    const clamped = Math.max(-180, Math.min(0, a));
    drag.current.angle = clamped;
    if (turnRef.current) turnRef.current.style.transform = `rotateY(${clamped}deg)`;
    if (shadeRef.current) shadeRef.current.style.opacity = String((-clamped / 180) * 0.55);
  };

  // Animate a turn to completion (or back), then commit the page change.
  const finishTurn = (commit: boolean) => {
    const d = drag.current.dir;
    if (!d) { setDir(null); return; }
    const end = commit ? (d === 'next' ? -180 : 0) : (d === 'next' ? 0 : -180);
    if (turnRef.current) turnRef.current.style.transition = 'transform .45s cubic-bezier(.22,.61,.36,1)';
    if (shadeRef.current) shadeRef.current.style.transition = 'opacity .45s';
    requestAnimationFrame(() => setAngle(end));
    window.setTimeout(() => {
      if (turnRef.current) turnRef.current.style.transition = 'none';
      if (shadeRef.current) shadeRef.current.style.transition = 'none';
      if (commit) setPage(p => Math.min(edition.pages, Math.max(1, p + (d === 'next' ? 1 : -1))));
      drag.current.dir = null; drag.current.busy = false;
      setDir(null);
    }, 470);
  };

  // Programmatic turn (buttons / tap zones).
  const turn = (d: 'next' | 'prev') => {
    if (drag.current.busy) return;
    if (d === 'next' && page >= edition.pages) return;
    if (d === 'prev' && page <= 1) return;
    drag.current.busy = true; drag.current.dir = d; setDir(d);
    requestAnimationFrame(() => { setAngle(d === 'next' ? 0 : -180); requestAnimationFrame(() => finishTurn(true)); });
  };

  // Drag-to-curl.
  const onDown = (e: React.PointerEvent) => {
    if (drag.current.busy) return;
    drag.current.active = true; drag.current.startX = e.clientX; drag.current.dir = null;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const g = drag.current; if (!g.active) return;
    const dx = e.clientX - g.startX;
    if (!g.dir) {
      if (Math.abs(dx) < 8) return;
      const d: 'next' | 'prev' = dx > 0 ? 'next' : 'prev';
      if ((d === 'next' && page >= edition.pages) || (d === 'prev' && page <= 1)) { g.active = false; return; }
      g.dir = d; setDir(d);
      if (turnRef.current) turnRef.current.style.transition = 'none';
      if (shadeRef.current) shadeRef.current.style.transition = 'none';
      setAngle(d === 'next' ? 0 : -180);
    }
    const w = window.innerWidth || 390;
    if (g.dir === 'next') setAngle(-(Math.max(0, dx) / w) * 180);
    else setAngle(-180 + (Math.max(0, -dx) / w) * 180);
  };
  const onUp = () => {
    const g = drag.current; if (!g.active) return; g.active = false;
    if (!g.dir) return;
    // Past the halfway point → complete the turn; otherwise snap back.
    const commit = g.dir === 'next' ? g.angle <= -90 : g.angle >= -90;
    finishTurn(commit);
  };

  // Images for the resting page + the turning leaf's two faces + the revealed page.
  const restImg  = u(page);
  const frontImg = dir === 'prev' ? u(page - 1) : u(page);
  const backImg  = dir === 'next' ? u(page + 1) : u(page);
  const underImg = dir === 'next' ? u(page + 1) : u(page);

  const faceBg = (src?: string): React.CSSProperties => ({
    position: 'absolute', inset: 0, backgroundColor: '#f7f3e8',
    backgroundImage: src ? `url(${src})` : undefined, backgroundSize: 'contain',
    backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backfaceVisibility: 'hidden',
  });
  const navBtn = (disabled: boolean): React.CSSProperties => ({
    width: 46, height: 46, borderRadius: 12, border: '1px solid rgba(255,255,255,.12)',
    background: disabled ? 'rgba(255,255,255,.03)' : 'rgba(255,255,255,.08)',
    color: disabled ? 'rgba(255,255,255,.2)' : '#fff', fontSize: 22, fontWeight: 700,
    cursor: disabled ? 'default' : 'pointer', flexShrink: 0,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* Book area */}
      <div
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden', background: '#e9e3d4',
          perspective: 1800, touchAction: 'pan-y', userSelect: 'none' }}>
        {/* Resting / revealed page underneath */}
        <div style={{ ...faceBg(dir ? underImg : restImg) }} />
        {/* Spine gutter shadow on the right */}
        <div aria-hidden style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 24,
          background: 'linear-gradient(270deg, rgba(0,0,0,.18), rgba(0,0,0,0))', pointerEvents: 'none' }} />
        {/* Turning leaf */}
        {dir && (
          <div ref={turnRef} style={{ position: 'absolute', inset: 0, transformOrigin: 'right center',
            transformStyle: 'preserve-3d', willChange: 'transform',
            boxShadow: '0 0 30px rgba(0,0,0,.3)' }}>
            <div style={{ ...faceBg(frontImg), zIndex: 2 }} />
            <div style={{ ...faceBg(backImg), transform: 'rotateY(180deg)' }} />
            <div ref={shadeRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0,
              background: 'linear-gradient(90deg, rgba(0,0,0,.4), rgba(0,0,0,0) 45%)' }} />
          </div>
        )}
        {!restImg && <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#666' }}>…</div>}
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 16px 14px', borderTop: '1px solid rgba(255,255,255,.08)', background: 'rgba(0,0,0,.3)', flexShrink: 0 }}>
        <button onClick={() => turn('next')} disabled={page >= edition.pages} style={navBtn(page >= edition.pages)}>‹</button>
        <div style={{ textAlign: 'center' }}>
          <input
            type="number" min={1} max={edition.pages} value={page}
            onChange={(e) => { const n = parseInt(e.target.value, 10); if (!isNaN(n)) setPage(Math.min(edition.pages, Math.max(1, n))); }}
            style={{ width: 64, textAlign: 'center', background: 'rgba(255,255,255,.08)', color: GOLD, fontWeight: 800,
              fontSize: 15, border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, padding: '6px 4px' }} />
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.35)', marginTop: 3 }}>
            {A(`من ${edition.pages}`, `of ${edition.pages}`)}
          </div>
        </div>
        <button onClick={() => turn('prev')} disabled={page <= 1} style={navBtn(page <= 1)}>›</button>
      </div>
    </div>
  );
};
