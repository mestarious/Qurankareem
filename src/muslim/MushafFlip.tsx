// Single-PDF "flip book" Mushaf reader.
//
// Reads ONE complete-Quran PDF hosted on Google Drive. The app downloads it
// once (cached in IndexedDB), then renders pages on demand with PDF.js and
// shows them one at a time with a page-turn animation + swipe/tap navigation —
// so the user never has to download or open the file by hand, and it works
// fully offline after the first open.
//
// The Drive file MUST be shared as "Anyone with the link → Viewer".
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useBackHandler } from '../hooks/useBackHandler';
import { usePageDwell, logQuranReadPages } from './quranLog';
import { createPortal } from 'react-dom';
import { Icon } from '../components/Icons';
import { Capacitor } from '@capacitor/core';
import { openNativeMushaf } from './nativeMushafPdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  MUSHAF_EDITIONS, type MushafEdition,
  mushafGet, downloadMushaf, mushafDelete,
} from './mushafStore';
import { MUSHAF_TOC, SURAH_NAMES, JUZ_NAMES } from './mushafIndex';
import { safePad, useBarIcons } from '../utils/safeArea';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const GREEN = '#059B52';
const GOLD  = '#FAC775';

// ── Page-turn sound (synthesised paper flip — no audio file, works offline) ──
// Modelled on a real page: soft "brown" noise (woody, not hissy) given a fast
// riffle flutter (the sheet fanning) under a quick attack + decay, then band-
// limited to the mid range and lightly low-passed so it sounds like paper, not
// static. Two short layers (the lift and the settle) give it a believable shape.
let flipAudioCtx: AudioContext | null = null;
function makeRustle(ctx: AudioContext, now: number, dur: number, gainPeak: number, flutterHz: number, sweepFrom: number, sweepTo: number) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    // brown noise (random walk) — softer, lower-mid energy than white noise
    last = (last + 0.09 * (Math.random() * 2 - 1));
    if (last > 1) last = 1; else if (last < -1) last = -1;
    last *= 0.985;
    const flutter = 0.55 + 0.45 * Math.sin(2 * Math.PI * flutterHz * t); // pages fanning
    const attack = t < 0.03 ? t / 0.03 : 1;
    const decay = Math.exp(-6.5 * t);
    data[i] = last * flutter * attack * decay;
  }
  const src = ctx.createBufferSource(); src.buffer = buf;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
  bp.frequency.setValueAtTime(sweepFrom, now);
  bp.frequency.linearRampToValueAtTime(sweepTo, now + dur);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(gainPeak, now + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  src.connect(bp); bp.connect(lp); lp.connect(g); g.connect(ctx.destination);
  src.start(now);
}
function playFlipSound() {
  try {
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    flipAudioCtx = flipAudioCtx || new AC();
    const ctx = flipAudioCtx!;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    makeRustle(ctx, now,         0.22, 0.5,  34, 600, 1600); // the lift / sweep
    makeRustle(ctx, now + 0.075, 0.16, 0.32, 26, 900, 1300); // the settle
  } catch { /* audio unavailable — ignore */ }
}

// ── Contents index (Introduction / By Juz / By Surah) ────────────────────────
// The per-edition page maps live in ./mushafIndex (built by scanning each
// downloaded Mushaf PDF for its introduction pages and the start page of every
// Juz and Surah), so the panel jumps to the right page in each edition's own
// pagination. `index` returns the entry (juz/surah) that contains a page.
type ContentsSection = 'intro' | 'juz' | 'surah';
const containingIndex = (starts: number[], page: number): number => {
  let found = 0;
  for (let i = 0; i < starts.length; i++) {
    if (starts[i] <= page) found = i; else break;
  }
  return found;
};
const toArabicNum = (n: number) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);

// The 16/18/21-line PDFs draw their ruled lines with a tiling pattern that
// some Android renderers fill flat pink (254,161,206). Map pink-tinted pixels
// back to the cream page and redraw the gold rule under each text line.
function repairRuledPanel(ctx: CanvasRenderingContext2D, w: number, h: number, lines: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const plain = new Uint8Array(w * h);
  let top = h, bottom = -1, left = w, right = -1;
  for (let i = 0, p = 0; p < d.length; i++, p += 4) {
    const r = d[p], g = d[p + 1], b = d[p + 2];
    if (r <= g + 2 || b <= g + 2) continue;
    if (Math.abs(r - 254) < 10 && Math.abs(g - 161) < 10 && Math.abs(b - 206) < 10) {
      plain[i] = 1;
      const x = i % w, y = (i - x) / w;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
    d[p] = Math.min(255, Math.round(r * 255 / 254));
    d[p + 1] = Math.min(255, Math.round(g * 253 / 161));
    d[p + 2] = Math.min(255, Math.round(b * 246 / 206));
  }
  if (bottom < 0) return;
  if (bottom - top > lines * 4) {
    const slice = (bottom - top + 1) / lines;
    const thick = Math.max(1, Math.round(slice * 0.024));
    for (let k = 1; k <= lines; k++) {
      const end = top + Math.round(k * slice);
      for (let y = Math.max(top, end - thick); y < Math.min(h, end); y++) {
        for (let x = left; x <= right; x++) {
          const i = y * w + x;
          if (plain[i]) { const p = i * 4; d[p] = 0xdd; d[p + 1] = 0xce; d[p + 2] = 0x96; }
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

export const MushafFlip: React.FC<{ lang: 'en' | 'ar'; onBack: () => void; edition?: MushafEdition }> = ({ lang, onBack, edition = MUSHAF_EDITIONS.lines15 }) => {
  useBarIcons(true); // dark reading screen
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const LAST_PAGE = edition.lastPageKey;

  const [phase, setPhase] = useState<'loading' | 'downloading' | 'ready' | 'error'>('loading');
  const [errMsg, setErrMsg] = useState('');
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(() => {
    const n = parseInt(localStorage.getItem(LAST_PAGE) || '1', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
  });
  const [img, setImg] = useState<string | null>(null);
  // Page-turn animation: base page shown underneath, flip page rotating over it.
  const [anim, setAnim] = useState<{ base: string; flip: string; dir: 1 | -1 } | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const zoom = zoomLevel > 1;
  const ZMAX = 3, ZSTEP = 0.001;
  const zoomIn  = () => setZoomLevel(z => Math.min(ZMAX, +(z + ZSTEP).toFixed(3)));
  const zoomOut = () => setZoomLevel(z => Math.max(1,    +(z - ZSTEP).toFixed(3)));
  const [dl, setDl] = useState<{ done: number; total: number } | null>(null);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem('mushaf_flip_sound') !== 'off');
  const toc = MUSHAF_TOC[edition.id];
  const [contentsTab, setContentsTab] = useState<ContentsSection>('surah');
  const [contentsOpen, setContentsOpen] = useState(false);
  useBackHandler(contentsOpen || zoom, () => { if (contentsOpen) setContentsOpen(false); else setZoomLevel(1); });

  // ── "Continue reading" marker: the page the reader last marked as read. Tap
  // the ★ to save the page you're on (and count what you read since your last
  // mark toward today's pages-read); tap it later, or ↩, to jump back here.
  const MARK_KEY = edition.lastPageKey.replace('_last_', '_mark_');
  const [savedPage, setSavedPage] = useState<number | null>(() => {
    const n = parseInt(localStorage.getItem(MARK_KEY) || '', 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  });
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  const toggleSound = () => setSoundOn(v => { const n = !v; localStorage.setItem('mushaf_flip_sound', n ? 'on' : 'off'); return n; });

  const pdfRef    = useRef<any>(null);
  const cacheRef  = useRef<Map<number, string>>(new Map());
  const generation = useRef(0);
  const nativePdf = useRef<Awaited<ReturnType<typeof openNativeMushaf>> | null>(null);
  const animTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const lineCount = /^lines(16|18|21)$/.test(edition.id) ? Number(edition.id.slice(5)) : 0;

  // ── Render one page to a JPEG data-URL (memoised) ──────────────────────────
  const renderPage = useCallback(async (n: number): Promise<string | null> => {
    const pdf = pdfRef.current;
    const native = nativePdf.current;
    if (n < 1 || n > (native?.numPages ?? pdf?.numPages ?? 0)) return null;
    const cached = cacheRef.current.get(n);
    if (cached) return cached;
    const target = Math.min(window.innerWidth, 1200) * (window.devicePixelRatio || 1);
    let url: string;
    if (native) {
      url = await native.render(n, Math.round(target));
    } else {
      const pageObj = await pdf.getPage(n);
      const vp0   = pageObj.getViewport({ scale: 1 });
      const scale = target / vp0.width;
      const vp    = pageObj.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width  = vp.width;
      canvas.height = vp.height;
      const ctx = canvas.getContext('2d')!;
      await pageObj.render({ canvasContext: ctx, viewport: vp }).promise;
      if (lineCount) repairRuledPanel(ctx, canvas.width, canvas.height, lineCount);
      url = canvas.toDataURL('image/jpeg', 0.88);
    }
    // Keep the cache small (full Quran is ~600 pages) — drop the farthest page.
    if (cacheRef.current.size > 12) {
      let far = n, dist = -1;
      for (const k of cacheRef.current.keys()) { const d = Math.abs(k - n); if (d > dist) { dist = d; far = k; } }
      cacheRef.current.delete(far);
    }
    cacheRef.current.set(n, url);
    return url;
  }, [lineCount]);

  // ── Load (cache → download with progress) then open with PDF.js ────────────
  const load = async () => {
    const token = ++generation.current;
    const stopped = () => generation.current !== token;
    setErrMsg('');
    setDl(null);
    setPhase('loading');
    try {
      let blob = await mushafGet(edition.idbKey);
      if (!blob) {
        if (stopped()) return;
        setPhase('downloading');
        await downloadMushaf(edition,
          (done, total) => { if (!stopped()) setDl({ done, total }); },
          stopped);
        blob = await mushafGet(edition.idbKey);
        if (!blob) throw new Error('not-pdf');
      }
      if (stopped()) return;
      setPhase('loading');

      // The 16/18/21-line editions can use the fast native pdfium renderer, but
      // it is not bullet-proof on every device/connection. Try it first, and if
      // it throws for ANY reason fall back to PDF.js — the same engine every
      // other edition opens with reliably — so the Mushaf still loads.
      const canNative = (edition.id === 'lines16' || edition.id === 'lines18' || edition.id === 'lines21')
        && Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('MushafPdf');
      if (canNative) {
        try {
          const doc = await openNativeMushaf(blob, stopped, Number(edition.id.slice(5)));
          if (stopped()) { await doc.close(); return; }
          nativePdf.current = doc;
          setNumPages(doc.numPages);
          setPhase('ready');
          return;
        } catch {
          if (stopped()) return;
          try { await nativePdf.current?.close(); } catch {}
          nativePdf.current = null;
          // fall through to PDF.js
        }
      }
      const buf = await blob.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
      if (stopped()) { await pdf.destroy(); return; }
      pdfRef.current = pdf;
      setNumPages(pdf.numPages);
      setPhase('ready');
    } catch (e: any) {
      if (stopped()) return;
      // The cached file wouldn't open in either renderer — it is almost always a
      // half-finished download (common on slow/dropping connections). Drop it so
      // "Retry" fetches a clean copy instead of reopening the broken one.
      if (e?.message !== 'cancelled') { try { await mushafDelete(edition.idbKey); } catch {} }
      setErrMsg(e?.message === 'not-pdf'
        ? A('تعذّر فتح الملف. تأكد أن ملف Drive مشارك: «أي شخص لديه الرابط».',
            'Couldn’t open the file. Make sure the Drive file is shared as "Anyone with the link".')
        : A('فشل تحميل المصحف. تحقّق من اتصالك ثم اضغط إعادة المحاولة.',
            'Couldn’t load the Mushaf. Check your connection and tap Retry.'));
      setPhase('error');
    }
  };

  useEffect(() => {
    load();
    return () => {
      generation.current++;
      nativePdf.current?.close().catch(() => {});
      nativePdf.current = null;
      pdfRef.current?.destroy().catch(() => {});
      pdfRef.current = null;
      if (animTimer.current) clearTimeout(animTimer.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  usePageDwell(edition.id, page, phase === 'ready', toc?.introEnd || 0);

  // ── Render the current page + prefetch neighbours ──────────────────────────
  useEffect(() => {
    if (phase !== 'ready') return;
    let live = true;
    let prefetchTimer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const url = await renderPage(page);
      if (live && url) setImg(url);
      localStorage.setItem(LAST_PAGE, String(page));
      // Let the current page paint before spending time on speculative renders.
      if (!live) return;
      prefetchTimer = setTimeout(() => {
        if (!live) return;
        // Warm both directions so a swipe either way shows an already-rendered page.
        renderPage(page + 1)
          .then(() => (live ? renderPage(page - 1) : null))
          .then(() => (live ? renderPage(page + 2) : null))
          .catch(() => {});
      }, 120);
    })().catch(() => {
      if (!live) return;
      setErrMsg(A('تعذّر عرض الصفحة. حاول مرة أخرى.', 'Couldn’t display this page. Try again.'));
      setPhase('error');
    });
    return () => { live = false; clearTimeout(prefetchTimer); };
  }, [page, phase, renderPage]);

  // Animate a real page turn: the leaving page rotates around the spine (right
  // edge, RTL) while the destination page is revealed underneath.
  const turnTo = (target: number, dir: 1 | -1) => {
    if (target < 1 || target > numPages || target === page) return;
    if (soundOn) playFlipSound();
    // While zoomed in, keep the zoom and swap pages instantly (no flip
    // animation, which would briefly flash the fit-size page).
    if (zoom) {
      renderPage(target).then(() => setPage(target)).catch(() => setPage(target));
      return;
    }
    const leaving = img;
    renderPage(target).then((t) => {
      const targetImg = t || img;
      if (leaving && targetImg) {
        // next: current page flips away over the next; prev: prev page flips in over current.
        setAnim(dir === 1
          ? { base: targetImg, flip: leaving, dir }
          : { base: leaving, flip: targetImg, dir });
        if (animTimer.current) clearTimeout(animTimer.current);
        animTimer.current = setTimeout(() => setAnim(null), 560);
      }
      setPage(target);
    }).catch(() => setPage(target));
  };

  const go = (dir: 1 | -1) => turnTo(page + dir, dir);

  // Jump to a Surah/Juz page from the contents panel (with a flip + sound).
  const jumpTo = (target: number) => {
    setContentsOpen(false);
    turnTo(target, target > page ? 1 : -1);
  };

  // Save the current page as the reading marker, and count the pages read since
  // the previous marker toward today's "pages read" stat.
  const introEnd = toc?.introEnd || 0;
  const markHere = () => {
    const prev = savedPage;
    setSavedPage(page);
    try { localStorage.setItem(MARK_KEY, String(page)); } catch { /* ignore */ }
    const from = (prev != null && page > prev && page - prev <= 50) ? prev : page - 1;
    const pages: string[] = [];
    for (let n = from + 1; n <= page; n++) if (n > introEnd) pages.push(`${edition.id}:${n}`);
    logQuranReadPages(pages);
    showToast(pages.length > 1
      ? A(`حُفظ · ${pages.length} صفحات قُرئت`, `Saved · ${pages.length} pages read`)
      : A(`حُفظت الصفحة ${page} ✓`, `Saved page ${page} ✓`));
  };
  // Tap ★: jump back to the saved page if you're away from it, else save here.
  const onStar = () => {
    if (savedPage != null && savedPage !== page) jumpTo(savedPage);
    else markHere();
  };
  // Long-press ★: move the marker to the current page even when away from it.
  const lpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lpFired = useRef(false);
  const starDown = () => { lpFired.current = false; lpTimer.current = setTimeout(() => { lpFired.current = true; markHere(); }, 450); };
  const starUp = () => { if (lpTimer.current) clearTimeout(lpTimer.current); };
  const starClick = () => { if (lpFired.current) { lpFired.current = false; return; } onStar(); };

  // ── Touch swipe ────────────────────────────────────────────────────────────
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touch.current) { touch.current = null; return; }
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    // A clearly-horizontal swipe turns the page (works zoomed too, where a
    // vertical drag instead pans the enlarged page). Require a longer, more
    // dominant horizontal move while zoomed so it isn't mistaken for panning.
    const minX = zoom ? 60 : 45;
    if (Math.abs(dx) < minX || Math.abs(dx) < Math.abs(dy) * (zoom ? 1.5 : 1)) return;
    // RTL (the way a Mushaf is read): swipe RIGHT → next page, swipe LEFT → previous.
    go(dx > 0 ? 1 : -1);
  };

  // ── UI ─────────────────────────────────────────────────────────────────────
  // Rendered as a full-screen overlay (portaled to <body>) so the Mushaf fills
  // the whole screen from header to bottom — above the app's bottom tab bar —
  // with the system-bar safe areas handled here.
  return createPortal((
    <div style={{ position: 'fixed', inset: 0, zIndex: 9000, background: '#0e0e0e',
      display: 'flex', flexDirection: 'column', minHeight: 0,
      padding: safePad(0) }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
        background: 'rgba(0,0,0,.85)', borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
        <button onClick={onBack}
          style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
            borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center',
            justifyContent: 'center', cursor: 'pointer' }}>
          <Icon name="arrow-left" sz={18} col="#fff" />
        </button>
        {phase === 'ready' && (
          <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
            <button aria-label={A('تصغير', 'Zoom out')} onClick={zoomOut} disabled={zoomLevel <= 1}
              style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
                borderRadius: 10, width: 34, height: 36, display: 'flex', alignItems: 'center',
                justifyContent: 'center', cursor: zoomLevel <= 1 ? 'default' : 'pointer', color: '#fff',
                fontSize: 22, fontWeight: 900, lineHeight: 1, opacity: zoomLevel <= 1 ? 0.4 : 1 }}>−</button>
            <button aria-label={A('تكبير', 'Zoom in')} onClick={zoomIn} disabled={zoomLevel >= ZMAX}
              style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
                borderRadius: 10, width: 34, height: 36, display: 'flex', alignItems: 'center',
                justifyContent: 'center', cursor: zoomLevel >= ZMAX ? 'default' : 'pointer', color: '#fff',
                fontSize: 19, fontWeight: 900, lineHeight: 1, opacity: zoomLevel >= ZMAX ? 0.4 : 1 }}>+</button>
          </div>
        )}
        <div style={{ flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>{A(edition.titleAr, edition.titleEn)}</div>
          <div style={{ color: GOLD, fontSize: 12 }}>
            {phase === 'ready'
              ? A(`صفحة ${page} من ${numPages}`, `Page ${page} of ${numPages}`)
              : A('اقرأ بتقليب الصفحات', 'Flip-page reader')}
          </div>
        </div>
        {phase === 'ready' && savedPage != null && savedPage !== page && (
          <button aria-label={A(`العودة إلى الصفحة ${savedPage}`, `Back to page ${savedPage}`)}
            onClick={() => jumpTo(savedPage)}
            style={{ background: `${GOLD}22`, border: `1px solid ${GOLD}66`, color: GOLD,
              borderRadius: 10, height: 34, padding: '0 9px', display: 'flex', alignItems: 'center',
              gap: 4, cursor: 'pointer', fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
            ↩ {savedPage}
          </button>
        )}
        {phase === 'ready' && (
          <button aria-label={A('حفظ مكان القراءة', 'Save reading place')}
            onClick={starClick}
            onPointerDown={starDown} onPointerUp={starUp} onPointerLeave={starUp}
            style={{ background: savedPage === page ? `${GOLD}22` : 'rgba(255,255,255,.08)',
              border: `1px solid ${savedPage === page ? `${GOLD}66` : 'rgba(255,255,255,.12)'}`,
              borderRadius: 10, width: 34, height: 34, display: 'flex', alignItems: 'center',
              justifyContent: 'center', cursor: 'pointer', fontSize: 16, flexShrink: 0,
              color: savedPage === page ? GOLD : 'rgba(255,255,255,.8)' }}>
            {savedPage === page ? '★' : '☆'}
          </button>
        )}
        {phase === 'ready' && (
          <button aria-label={A('الفهرس', 'Contents')} onClick={() => setContentsOpen(true)}
            style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
              borderRadius: 10, width: 34, height: 34, display: 'flex', alignItems: 'center',
              justifyContent: 'center', cursor: 'pointer', fontSize: 15, flexShrink: 0 }}>
            📑
          </button>
        )}
        {phase === 'ready' && (
          <button aria-label={soundOn ? A('كتم صوت التقليب', 'Mute page sound') : A('تشغيل صوت التقليب', 'Unmute page sound')}
            onClick={toggleSound}
            style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
              borderRadius: 10, width: 34, height: 34, display: 'flex', alignItems: 'center',
              justifyContent: 'center', cursor: 'pointer', fontSize: 15, flexShrink: 0 }}>
            {soundOn ? '🔊' : '🔇'}
          </button>
        )}
      </div>

      {/* Contents — Introduction / By Juz / By Surah (scanned from each Mushaf) */}
      {contentsOpen && toc && createPortal((() => {
        const curSurah = containingIndex(toc.surah, page);   // 0-based surah index on this page
        const curJuz = containingIndex(toc.juz, page);
        const inIntro = page <= toc.introEnd;
        const tabs: { id: ContentsSection; ar: string; en: string }[] = [
          { id: 'intro', ar: 'المقدمة',   en: 'Introduction' },
          { id: 'juz',   ar: 'حسب الجزء', en: 'By Juz' },
          { id: 'surah', ar: 'حسب السورة', en: 'By Surah' },
        ];
        return (
        <div onClick={(e) => { if (e.target === e.currentTarget) setContentsOpen(false); }}
          style={{ position: 'fixed', inset: 0, zIndex: 100000, background: 'rgba(0,0,0,.6)',
            display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: safePad(16) }}>
          <div style={{ background: '#121212', borderRadius: 20, maxHeight: '80vh',
            width: '100%', maxWidth: 560, marginInline: 'auto',
            display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ width: 40, height: 4, borderRadius: 9999, background: 'rgba(255,255,255,.18)', margin: '12px auto 10px' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 16px 12px' }}>
              <span style={{ fontSize: 20 }}>📑</span>
              <div style={{ color: '#fff', fontWeight: 900, fontSize: 17, flex: 1 }}>{A('الفهرس', 'Contents')}</div>
              <button onClick={() => setContentsOpen(false)}
                style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
                  borderRadius: 9, width: 30, height: 30, color: 'rgba(255,255,255,.6)', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'flex', gap: 8, padding: '0 16px 12px' }}>
              {tabs.map(t => (
                <button key={t.id} onClick={() => setContentsTab(t.id)}
                  style={{ flex: 1, padding: '9px 0', borderRadius: 11, cursor: 'pointer', fontWeight: 800, fontSize: 13,
                    border: `1px solid ${contentsTab === t.id ? GREEN : 'rgba(255,255,255,.12)'}`,
                    background: contentsTab === t.id ? `${GREEN}22` : 'rgba(255,255,255,.04)',
                    color: contentsTab === t.id ? '#fff' : 'rgba(255,255,255,.6)' }}>
                  {A(t.ar, t.en)}
                </button>
              ))}
            </div>

            <div style={{ overflowY: 'auto', padding: '0 10px 16px' }}>
              {/* Introduction */}
              {contentsTab === 'intro' && toc.intro.map((it, i) => (
                <button key={i} onClick={() => jumpTo(it.page)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '13px 10px',
                    borderBottom: '1px solid rgba(255,255,255,.05)', background: inIntro && i === 0 ? 'rgba(255,255,255,.05)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 8 }}>
                  <span style={{ color: '#fff', fontSize: 14, fontWeight: 600, flex: 1, minWidth: 0 }}>
                    {A(it.ar, it.en)}
                    {it.span && it.span[1] > it.span[0] && (
                      <span style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, fontWeight: 600 }}>
                        {'  '}{A(`الصفحات ${it.span[0]}–${it.span[1]}`, `pages ${it.span[0]}–${it.span[1]}`)}
                      </span>
                    )}
                  </span>
                  <span style={{ color: GOLD, fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
                    {A('ص', 'p.')} {it.page}
                  </span>
                </button>
              ))}

              {toc.unverified && contentsTab !== 'intro' && (
                <div style={{ padding: '18px 12px', color: 'rgba(255,255,255,.6)', fontSize: 13, lineHeight: 1.6, textAlign: 'center' }}>
                  {A('فهرس الأجزاء والسور لهذه النسخة قيد المراجعة حتى لا يأخذك إلى صفحة خاطئة. استخدم أرقام الصفحات مؤقتاً.',
                     'The Juz and Surah index for this edition is being re-checked so it never jumps to the wrong page. Use page numbers for now.')}
                </div>
              )}

              {/* By Juz */}
              {contentsTab === 'juz' && !toc.unverified && toc.juz.map((pg, i) => (
                <button key={i} onClick={() => jumpTo(pg)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '11px 10px',
                    borderBottom: '1px solid rgba(255,255,255,.05)', background: i === curJuz && !inIntro ? 'rgba(255,255,255,.06)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 8 }}>
                  <span style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: 12, fontWeight: 800,
                    background: i === curJuz && !inIntro ? GREEN : 'rgba(255,255,255,.06)', color: '#fff' }}>
                    {A(toArabicNum(i + 1), String(i + 1))}
                  </span>
                  <span style={{ color: '#fff', fontSize: 14, fontWeight: 600, flex: 1, minWidth: 0,
                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {A(`الجزء ${toArabicNum(i + 1)}`, `Juz ${i + 1}`)}
                    <span style={{ color: 'rgba(255,255,255,.5)', fontSize: 12, fontWeight: 600 }}>{'  ·  '}{JUZ_NAMES[i].ar}</span>
                  </span>
                  <span style={{ color: GOLD, fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
                    {toc.approxJuz?.includes(i + 1) ? '≈ ' : ''}{A('ص', 'p.')} {pg}
                  </span>
                </button>
              ))}

              {/* By Surah */}
              {contentsTab === 'surah' && !toc.unverified && toc.surah.map((pg, i) => (
                <button key={i} onClick={() => jumpTo(pg)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '11px 10px',
                    borderBottom: '1px solid rgba(255,255,255,.05)', background: i === curSurah && !inIntro ? 'rgba(255,255,255,.06)' : 'transparent',
                    border: 'none', cursor: 'pointer', textAlign: 'left', borderRadius: 8 }}>
                  <span style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0, display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: 12, fontWeight: 800,
                    background: i === curSurah && !inIntro ? GREEN : 'rgba(255,255,255,.06)', color: '#fff' }}>
                    {A(toArabicNum(i + 1), String(i + 1))}
                  </span>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                    <span style={{ color: '#fff', fontSize: 15, fontWeight: 700, overflow: 'hidden',
                      textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {A(SURAH_NAMES[i].ar, SURAH_NAMES[i].en)}
                    </span>
                    <span style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, fontWeight: 600, overflow: 'hidden',
                      textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {A(SURAH_NAMES[i].en, SURAH_NAMES[i].ar)}
                    </span>
                  </span>
                  <span style={{ color: GOLD, fontSize: 12, fontWeight: 800, flexShrink: 0 }}>
                    {A('ص', 'p.')} {pg}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        );
      })(), document.body)}


      {/* Toast (reading-place saved) */}
      {toast && (
        <div style={{ position: 'absolute', left: '50%', top: 64, transform: 'translateX(-50%)',
          background: 'rgba(0,0,0,.9)', border: `1px solid ${GOLD}55`, color: '#fff',
          padding: '9px 16px', borderRadius: 12, fontSize: 13, fontWeight: 700, zIndex: 50,
          pointerEvents: 'none', whiteSpace: 'nowrap', boxShadow: '0 6px 24px rgba(0,0,0,.5)' }}>
          {toast}
        </div>
      )}

      {/* Stage */}
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
        style={{ flex: 1, position: 'relative', overflowX: 'hidden', overflowY: zoom ? 'auto' : 'hidden',
          background: '#1a1a1a', display: 'flex', alignItems: zoom ? 'flex-start' : 'center', justifyContent: 'center',
          perspective: 1600 }}>

        {phase === 'loading' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 24, textAlign: 'center' }}>
            <div style={{ width: 34, height: 34, borderRadius: '50%', border: `3px solid ${GREEN}`,
              borderTopColor: 'transparent', animation: 'mfSpin .7s linear infinite' }} />
            <span style={{ color: 'rgba(255,255,255,.7)', fontSize: 13 }}>{A('جارٍ الفتح…', 'Opening…')}</span>
          </div>
        )}

        {phase === 'downloading' && (() => {
          const mb = (b: number) => (b / 1048576).toFixed(1);
          const pct = dl && dl.total > 0 ? Math.min(100, Math.floor((dl.done / dl.total) * 100)) : null;
          return (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12,
              padding: 28, textAlign: 'center', width: '100%', maxWidth: 340, boxSizing: 'border-box' }}>
              <span style={{ fontSize: 34 }}>📕</span>
              <span style={{ color: '#fff', fontSize: 15, fontWeight: 800 }}>
                {A('جارٍ تنزيل المصحف', 'Downloading the Mushaf')}
              </span>
              <span style={{ color: GOLD, fontSize: 40, fontWeight: 900, lineHeight: 1 }}>
                {pct !== null ? `${pct}%` : '…'}
              </span>
              <div style={{ width: '100%', height: 10, borderRadius: 6, background: 'rgba(255,255,255,.08)', overflow: 'hidden' }}>
                {pct !== null ? (
                  <div style={{ height: '100%', width: `${pct}%`, borderRadius: 6,
                    background: `linear-gradient(90deg, ${GREEN}, ${GOLD})`, transition: 'width .3s' }} />
                ) : (
                  <div style={{ height: '100%', width: '35%', borderRadius: 6, background: GREEN,
                    animation: 'mfIndet 1.2s ease-in-out infinite' }} />
                )}
              </div>
              <span style={{ color: 'rgba(255,255,255,.55)', fontSize: 12 }}>
                {dl
                  ? (dl.total > 0 ? `${mb(dl.done)} MB / ${mb(dl.total)} MB` : `${mb(dl.done)} MB`)
                  : A('جارٍ الاتصال…', 'Connecting…')}
              </span>
              <span style={{ color: 'rgba(255,255,255,.35)', fontSize: 12 }}>
                {A('مرة واحدة فقط — يُحفظ على جهازك ويعمل بدون إنترنت بعد ذلك.',
                   'One time only — saved to your device, works offline afterwards.')}
              </span>
            </div>
          );
        })()}

        {phase === 'error' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: 28, textAlign: 'center' }}>
            <span style={{ color: '#f0a0a0', fontSize: 13, lineHeight: 1.5 }}>{errMsg}</span>
            <button onClick={() => { load(); }}
              style={{ background: GREEN, color: '#fff', border: 'none', borderRadius: 12,
                padding: '10px 20px', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
              {A('إعادة المحاولة', 'Retry')}
            </button>
          </div>
        )}

        {phase === 'ready' && anim ? (
          // Page-turn: destination page underneath, leaving/incoming page rotating over it.
          <>
            <img src={anim.base} alt="" aria-hidden="true"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%',
                objectFit: 'contain', display: 'block' }} />
            <div className={anim.dir === 1 ? 'mf-turn-next' : 'mf-turn-prev'}
              style={{ position: 'absolute', inset: 0, transformOrigin: 'right center',
                backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', willChange: 'transform' }}>
              <img src={anim.flip} alt={`Page ${page}`}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block',
                  boxShadow: '0 0 28px rgba(0,0,0,0.45)' }} />
            </div>
          </>
        ) : phase === 'ready' && img ? (
          <img key={page} src={img} alt={`Page ${page}`}
            style={{ width: zoom ? `${zoomLevel * 100}%` : '100%', height: zoom ? 'auto' : '100%',
              maxWidth: zoom ? 'none' : '100%', maxHeight: zoom ? 'none' : '100%',
              flexShrink: 0, objectFit: 'contain', display: 'block' }} />
        ) : null}

        {/* Tap zones (only when not zoomed; when zoomed, the floating arrows turn pages). */}
        {phase === 'ready' && !zoom && (
          <>
            <button aria-label={A('السابق', 'Previous')} onClick={() => go(-1)} disabled={page <= 1}
              style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '32%',
                background: 'none', border: 'none', cursor: page <= 1 ? 'default' : 'pointer' }} />
            <button aria-label={A('التالي', 'Next')} onClick={() => go(1)} disabled={page >= numPages}
              style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '32%',
                background: 'none', border: 'none', cursor: page >= numPages ? 'default' : 'pointer' }} />
          </>
        )}
      </div>

      {/* Bottom navigation bar removed — turn pages by swiping or tapping the
          left/right edges of the page. */}

      <style>{`
        @keyframes mfSpin{to{transform:rotate(360deg)}}
        @keyframes mfIndet{0%{transform:translateX(-100%)}100%{transform:translateX(290%)}}
        /* Real page turn: pivot on the spine (right edge, RTL). The leaving page
           rotates past 90° so its back faces away (backface hidden → it vanishes),
           revealing the next page underneath; prev plays the same flip in reverse. */
        @keyframes mfTurnNext{from{transform:rotateY(0deg)}to{transform:rotateY(-165deg)}}
        @keyframes mfTurnPrev{from{transform:rotateY(-165deg)}to{transform:rotateY(0deg)}}
        .mf-turn-next{animation:mfTurnNext .56s cubic-bezier(.4,0,.2,1) forwards}
        .mf-turn-prev{animation:mfTurnPrev .56s cubic-bezier(.4,0,.2,1) forwards}
      `}</style>

      {/* Floating page-turn arrows — only while zoomed in. Anchored to the
          screen (not the scrolling/panned page), so they stay reachable after
          you pan around a zoomed page. Turning keeps the current zoom level. */}
      {phase === 'ready' && zoom && (() => {
        const btn = (side: 'left' | 'right', disabled: boolean): React.CSSProperties => ({
          position: 'fixed', [side]: `calc(14px + var(--sa-${side === 'left' ? 'l' : 'r'}))`, bottom: 'calc(var(--sa-b) + 18px)',
          zIndex: 9100, width: 48, height: 48, borderRadius: 24, background: 'rgba(0,0,0,.6)',
          border: '1px solid rgba(255,255,255,.22)', backdropFilter: 'blur(6px)', color: '#fff',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.35 : 1,
        });
        return (
          <>
            {/* Left = previous (←), right = next (→). */}
            <button aria-label={A('السابق', 'Previous')} onClick={() => go(-1)} disabled={page <= 1}
              style={btn('left', page <= 1)}>
              <Icon name="arrow-left" sz={22} col="#fff" />
            </button>
            <button aria-label={A('التالي', 'Next')} onClick={() => go(1)} disabled={page >= numPages}
              style={btn('right', page >= numPages)}>
              <span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}>
                <Icon name="arrow-left" sz={22} col="#fff" />
              </span>
            </button>
          </>
        );
      })()}
    </div>
  ), document.body);
};
