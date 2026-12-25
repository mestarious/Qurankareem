// "Quran Kareem" reader — continuous, reflowing text with pinch-to-zoom, four
// script themes (IndoPak / Mushaf Tajweed / Mushaf / Uthmanic), recitation,
// bookmarks, autoscroll, translation, search, go-to, tafsir and a Hifz mode.
//
// Text sources (all bundled, nothing is typed by hand):
//   Uthmani text + English  → src/data/quran/quran.json (risan/quran-json)
//   Tajweed colour ranges   → src/data/quran/tajweed.json (Quran.com tajweed
//                             rules, transferred onto the Uthmani text)
//   IndoPak text + font     → QuranWBW / Quran.com IndoPak v9.6 + font v4.2.2
//   Juz / ruku positions    → quran-meta
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '../hooks/useBackHandler';
import { logQuranRead } from './quranLog';
import { loadQuran, SURAHS, type SurahText } from '../data/quran';
import readerMeta from '../data/quran/readerMeta.json';
import { getBlobUrl, getJSON } from '../utils/quranOffline';
import {
  RECITERS, TAFSIRS, ayahUrl, surahUrl, fetchAyahTafsir, tafKey, getAudio, htmlToText,
} from './quranShared';
import { ReciterPicker, TafsirPicker } from './QuranPickers';
import { useBarIcons } from '../utils/safeArea';

type Lang = 'en' | 'ar';
type Theme = 'indopak' | 'tajweed' | 'mushaf' | 'uthmanic' | 'scheherazade' | 'naskh' | 'lateef';
type Bg = 'light' | 'sepia' | 'dark';
interface Pos { s: number; a: number }
interface Bookmark extends Pos { t: number }
interface Settings { theme: Theme; size: number; bg: Bg; translation: boolean; hifz: boolean; awake: boolean }

const JUZ = (readerMeta as { juz: number[][] }).juz;
const RUKU = (readerMeta as { ruku: number[][] }).ruku;
// surah → (ayah that starts a ruku → ruku number within the surah)
const RUKU_START: Record<number, Record<number, number>> = {};
for (const [s, a] of RUKU) { const m = (RUKU_START[s] ||= {}); m[a] = Object.keys(m).length + 1; }

const FONT: Record<Theme, string> = {
  indopak: "'IndoPak QWBW'",
  tajweed: "'KFGQPC Hafs', 'Amiri Quran', serif",
  mushaf: "'KFGQPC Hafs', 'Amiri Quran', serif",
  uthmanic: "'Amiri Quran', 'KFGQPC Hafs', serif",
  scheherazade: "'Scheherazade New', serif",
  naskh: "'Noto Naskh Arabic', serif",
  lateef: "'Lateef', serif",
};

// Each face sets its own body size differently, so a theme can scale the chosen
// size to keep the text looking the same size when you switch between them.
const FONT_SCALE: Partial<Record<Theme, number>> = { scheherazade: 0.92, naskh: 0.95, lateef: 1.3 };

// Tajweed rule index → [colour, English, Arabic]. Order matches tajweed.json.
const RULES: [string, string, string][] = [
  ['#9AA0A6', 'Hamzat al-Wasl', 'همزة الوصل'],
  ['#9AA0A6', 'Lam Shamsiyyah', 'اللام الشمسية'],
  ['#9AA0A6', 'Silent letter', 'حرف لا يُنطق'],
  ['#537FFF', 'Madd — 2 counts', 'مد طبيعي — حركتان'],
  ['#4050FF', 'Madd — 2, 4 or 6 counts', 'مد جائز — ٢ أو ٤ أو ٦'],
  ['#2144C1', 'Madd — 4 or 5 counts', 'مد واجب — ٤ أو ٥'],
  ['#000EBC', 'Madd — 6 counts', 'مد لازم — ٦ حركات'],
  ['#DD0008', 'Qalqalah', 'قلقلة'],
  ['#FF7E1E', 'Ghunnah', 'غنّة'],
  ['#9400A8', 'Ikhfa', 'إخفاء'],
  ['#D500B7', 'Ikhfa Shafawi', 'إخفاء شفوي'],
  ['#169777', 'Idgham with Ghunnah', 'إدغام بغنّة'],
  ['#169200', 'Idgham without Ghunnah', 'إدغام بلا غنّة'],
  ['#58B800', 'Idgham Shafawi', 'إدغام شفوي'],
  ['#26BFFD', 'Iqlab', 'إقلاب'],
  ['#A1A1A1', 'Idgham Mutajanisayn', 'إدغام متجانسين'],
  ['#A1A1A1', 'Idgham Mutaqaribayn', 'إدغام متقاربين'],
];
const LEGEND = [7, 8, 9, 10, 11, 12, 13, 14, 3, 4, 5, 6, 0, 1, 2];

const PALETTE: Record<Bg, { page: string; ink: string; sub: string; bar: string; barInk: string; chip: string; hl: string; line: string; card: string }> = {
  light: { page: '#F4F9F1', ink: '#101410', sub: '#4b5a4d', bar: '#9CC5A4', barInk: '#0c2415', chip: '#B9DDB0', hl: 'rgba(110,165,95,.26)', line: 'rgba(0,0,0,.12)', card: '#fff' },
  sepia: { page: '#F6ECD5', ink: '#2b2115', sub: '#6b5a41', bar: '#D9C39A', barInk: '#2b2115', chip: '#EBDDB9', hl: 'rgba(170,130,60,.26)', line: 'rgba(0,0,0,.14)', card: '#FFF9EA' },
  dark:  { page: '#0d1117', ink: '#F2F4F3', sub: 'rgba(255,255,255,.6)', bar: '#12301F', barInk: '#fff', chip: '#1D4A30', hl: 'rgba(var(--acc),.3)', line: 'rgba(255,255,255,.12)', card: '#161c24' },
};

const DEFAULTS: Settings = { theme: 'tajweed', size: 15, bg: 'sepia', translation: false, hifz: false, awake: false };
const MIN_SIZE = 14, MAX_SIZE = 72;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function loadSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('quran:reader') || '{}');
    return {
      ...DEFAULTS, ...s,
      theme: (['indopak', 'tajweed', 'mushaf', 'uthmanic'] as Theme[]).includes(s.theme) ? s.theme : DEFAULTS.theme,
      bg: (['light', 'sepia', 'dark'] as Bg[]).includes(s.bg) ? s.bg : DEFAULTS.bg,
      size: clamp(Number(s.size) || DEFAULTS.size, MIN_SIZE, MAX_SIZE),
    };
  } catch { return DEFAULTS; }
}
function loadList<T>(key: string, fallback: T): T {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; }
}
const save = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full */ } };

export function loadLastQuranPos(): Pos | null {
  const p = loadList<Pos | null>('quran:lastPos', null);
  if (!p || !(p.s >= 1 && p.s <= 114) || !(p.a >= 1)) return null;
  // The reader opens straight at this position, so an ayah past the end of its
  // surah (older data, edited storage) must not reach it.
  return { s: p.s, a: Math.min(p.a, SURAHS[p.s - 1].total_verses) };
}

const arNum = (n: number) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
const keyOf = (s: number, a: number) => `${s}:${a}`;
const cmp = (a: Pos, b: number[]) => a.s - b[0] || a.a - b[1];
function juzOf(p: Pos): number {
  let j = 1;
  for (let i = 0; i < JUZ.length; i++) if (cmp(p, JUZ[i]) >= 0) j = i + 1;
  return j;
}
// Letters only (no vowel marks), with alef/ya forms folded — for Arabic search.
const bare = (t: string) => t.replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
  .replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي');

function paint(text: string, runs: number[] | undefined): React.ReactNode {
  if (!runs || !runs.length) return text;
  const out: React.ReactNode[] = [];
  let p = 0;
  for (let i = 0; i < runs.length; i += 3) {
    const st = runs[i], ln = runs[i + 1];
    if (st > p) out.push(text.slice(p, st));
    out.push(<span key={i} className={`tj${runs[i + 2]}`}>{text.slice(st, st + ln)}</span>);
    p = st + ln;
  }
  if (p < text.length) out.push(text.slice(p));
  return out;
}

// ── One surah. Memoised: highlights are applied to the DOM directly, so a
// 286-ayah surah never re-renders just because the selection or audio moved.
const SurahBlock = React.memo<{
  surah: SurahText; taj: number[][] | null; ip: string[] | null; theme: Theme;
  translation: boolean; bism: string; bismRuns?: number[]; lang: Lang;
}>(({ surah, taj, ip, theme, translation, bism, bismRuns, lang }) => {
  const meta = SURAHS[surah.id - 1];
  const rukus = RUKU_START[surah.id] || {};
  const arabic = (n: number, a: string) => {
    if (theme === 'indopak') return ip ? ip[n - 1] : a;                    // number glyph is inside the text
    // Only KFGQPC draws bare digits as the ayah rosette; every other face needs
    // the end-of-ayah mark before the number to show one.
    const kfgqpc = theme === 'tajweed' || theme === 'mushaf';
    if (!kfgqpc) return <>{a}{' ۝' + arNum(n)}</>;
    return <>{theme === 'tajweed' ? paint(a, taj?.[n - 1]) : a}{' ' + arNum(n)}</>;
  };
  const rukuMark = (n: number) => (
    <div key={`r${n}`} className="qr-ruku">{lang === 'ar' ? arNum(n) : n}</div>
  );
  const items: React.ReactNode[] = [];
  let flow: React.ReactNode[] = [];
  const flushFlow = (k: string) => { if (flow.length) { items.push(<div key={k} className="qr-flow">{flow}</div>); flow = []; } };
  for (const v of surah.verses) {
    const ruku = rukus[v.n];
    if (ruku && ruku > 1) { flushFlow(`f${v.n}`); items.push(rukuMark(ruku - 1)); }
    if (translation) {
      items.push(
        <div key={v.n} data-k={keyOf(surah.id, v.n)} className="qa qr-row">
          <div className="qr-tr">{v.n}. {v.t}</div>
          <div className="qr-ar">{arabic(v.n, v.a)}</div>
        </div>,
      );
    } else {
      flow.push(<span key={v.n} data-k={keyOf(surah.id, v.n)} className="qa">{arabic(v.n, v.a)} </span>);
    }
  }
  flushFlow('fl');
  items.push(rukuMark(Object.keys(rukus).length || 1));
  return (
    <section data-surah={surah.id}>
      <div className="qr-title">
        <div className="qr-title-ar">سورة {meta.name}</div>
        <div className="qr-title-en">{surah.id}. {meta.transliteration} · {meta.translation}</div>
      </div>
      {surah.id !== 1 && surah.id !== 9 && bism && (
        <div className="qr-bism">{theme === 'tajweed' ? paint(bism, bismRuns) : bism}</div>
      )}
      {items}
    </section>
  );
});

const Sheet: React.FC<{ title: string; onClose: () => void; pal: typeof PALETTE.light; children: React.ReactNode; full?: boolean }> =
  ({ title, onClose, pal, children, full }) => (
    <div onClick={onClose} style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'rgba(0,0,0,.45)', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end',
      paddingTop: full ? 0 : 'var(--sa-t)', paddingLeft: full ? 0 : 'var(--sa-l)', paddingRight: full ? 0 : 'var(--sa-r)' }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: pal.page, color: pal.ink, borderRadius: full ? 0 : '18px 18px 0 0',
        height: full ? '100%' : undefined, maxHeight: full ? '100%' : '82%', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        width: '100%', maxWidth: full ? undefined : 720, marginInline: 'auto',
        paddingBottom: 'var(--sa-b)', paddingLeft: full ? 'var(--sa-l)' : 0, paddingRight: full ? 'var(--sa-r)' : 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 14px', paddingTop: full ? 'calc(12px + var(--sa-t))' : 12, background: full ? 'rgb(var(--acc-d))' : 'transparent', color: full ? '#fff' : pal.ink,
          borderBottom: `1px solid ${pal.line}`, flexShrink: 0 }}>
          <span style={{ flex: 1, fontWeight: 900, fontSize: 16 }}>{title}</span>
          <button onClick={onClose} aria-label="close" style={{ background: 'none', border: 'none', color: 'inherit', fontSize: 20, cursor: 'pointer', padding: '2px 8px' }}>✕</button>
        </div>
        <div style={{ overflowY: 'auto', padding: 14, flex: 1, minHeight: 0 }}>{children}</div>
      </div>
    </div>
  );

type Panel = null | 'more' | 'goto' | 'search' | 'bookmarks' | 'customize' | 'legend' | 'tafsir' | 'ayah' | 'audio' | 'reciter' | 'tafsirPick';

export const QuranReader: React.FC<{
  start: Pos; lang: Lang; onBack: () => void;
  reciterId: string; setReciterId: (id: string) => void;
  rate: number; setRate: (r: number) => void;
  tafsirSlug: string | null; setTafsirSlug: (slug: string | null) => void;
  autoPlay?: boolean;
}> = ({ start, lang, onBack, reciterId, setReciterId, rate, setRate, tafsirSlug, setTafsirSlug, autoPlay }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const N = (n: number) => (lang === 'ar' ? arNum(n) : String(n));

  const [quran, setQuran] = useState<SurahText[] | null>(null);
  const [taj, setTaj] = useState<number[][][] | null>(null);
  const [ip, setIp] = useState<string[][] | null>(null);
  const [st, setSt] = useState<Settings>(loadSettings);
  const [ids, setIds] = useState<number[]>([start.s]);
  const [cur, setCur] = useState<Pos>(start);
  const [sel, setSel] = useState<Pos | null>(null);
  const [chrome, setChrome] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() => loadList<Bookmark[]>('quran:bookmarks', []));
  const [readMark, setReadMark] = useState<Pos | null>(() => loadList<Pos | null>('quran:readMark', null));
  const [toast, setToast] = useState('');

  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingJump = useRef<Pos | null>(start.a > 1 ? start : null);
  const pal = PALETTE[st.bg];
  useBarIcons(st.bg === 'dark');
  const update = (patch: Partial<Settings>) => setSt((p) => { const nx = { ...p, ...patch }; save('quran:reader', nx); return nx; });
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 1600); };

  useBackHandler(panel !== null, () => setPanel(null));

  // ── Data ──
  useEffect(() => { let on = true; loadQuran().then((q) => { if (on) setQuran(q); }); return () => { on = false; }; }, []);
  useEffect(() => {
    let on = true;
    if (st.theme === 'tajweed' && !taj) import('../data/quran/tajweed.json').then((m) => { if (on) setTaj(((m as any).default ?? m) as number[][][]); });
    if (st.theme === 'indopak' && !ip) import('../data/quran/indopak.json').then((m) => { if (on) setIp(((m as any).default ?? m) as string[][]); });
    return () => { on = false; };
  }, [st.theme, taj, ip]);
  const ready = !!quran && (st.theme !== 'tajweed' || !!taj) && (st.theme !== 'indopak' || !!ip);

  const verse = (p: Pos) => quran?.[p.s - 1]?.verses[p.a - 1];
  const surahName = (s: number) => (lang === 'ar' ? SURAHS[s - 1].name : SURAHS[s - 1].transliteration);
  const refLabel = (p: Pos) => `${surahName(p.s)} ${N(p.s)}:${N(p.a)}`;

  // ── Navigation ──
  const el = (p: Pos) => scrollRef.current?.querySelector(`[data-k="${keyOf(p.s, p.a)}"]`) as HTMLElement | null;
  const scrollTo = (p: Pos, block: ScrollLogicalPosition = 'start', smooth = false) => {
    const sc = scrollRef.current; if (!sc) return;
    if (p.a <= 1 && block === 'start') {
      const sec = sc.querySelector(`[data-surah="${p.s}"]`) as HTMLElement | null;
      if (sec) sc.scrollTop = sec.offsetTop; return;
    }
    el(p)?.scrollIntoView({ block, behavior: smooth ? 'smooth' : 'auto' });
  };
  const goTo = (p: Pos) => {
    setPanel(null); setSel(p); setCur(p);
    if (ids.includes(p.s)) { scrollTo(p); return; }
    pendingJump.current = p; setIds([p.s]);
  };
  useEffect(() => {
    if (!ready) return;
    const p = pendingJump.current;
    if (p && ids.includes(p.s)) { pendingJump.current = null; requestAnimationFrame(() => scrollTo(p)); }
    else if (p === null && ids.length === 1 && scrollRef.current && !el(cur)) scrollRef.current.scrollTop = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, ids]);

  const appendNext = useCallback(() => setIds((l) => { const last = l[l.length - 1]; return last < 114 ? [...l, last + 1] : l; }), []);

  // Track the ayah at the top of the screen; load the next surah near the end.
  const onScroll = useCallback(() => {
    const sc = scrollRef.current; if (!sc) return;
    if (sc.scrollHeight - sc.scrollTop - sc.clientHeight < 900) appendNext();
    const r = sc.getBoundingClientRect();
    for (const dy of [70, 110, 160, 230]) {
      const hit = (document.elementFromPoint(r.left + r.width / 2, r.top + dy) as HTMLElement | null)?.closest('[data-k]') as HTMLElement | null;
      if (hit && sc.contains(hit)) {
        const [s, a] = hit.dataset.k!.split(':').map(Number);
        setCur((c) => (c.s === s && c.a === a ? c : { s, a }));
        return;
      }
    }
  }, [appendNext]);
  const rafRef = useRef(0);
  const handleScroll = () => { cancelAnimationFrame(rafRef.current); rafRef.current = requestAnimationFrame(onScroll); };
  useEffect(() => { if (ready) onScroll(); }, [ready, ids, st.theme, st.translation, onScroll]);
  useEffect(() => { save('quran:lastPos', cur); }, [cur]);

  // ── Reading log: an ayah counts once it has stayed on screen for 2 s ──
  useEffect(() => {
    const root = scrollRef.current;
    if (!ready || !root || typeof IntersectionObserver === 'undefined') return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const seen = new Set<string>();
    const batch: Record<number, number[]> = {};
    const flush = () => { for (const s of Object.keys(batch)) { logQuranRead({ surah: +s, ayahs: batch[+s] }); delete batch[+s]; } };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const k = (e.target as HTMLElement).dataset.k; if (!k) continue;
        const visible = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= (e.rootBounds?.height || 0) * 0.5);
        if (visible && !seen.has(k) && !timers.has(k)) {
          timers.set(k, setTimeout(() => { timers.delete(k); seen.add(k); const [s, a] = k.split(':').map(Number); (batch[s] ||= []).push(a); }, 2000));
        } else if (!visible && timers.has(k)) { clearTimeout(timers.get(k)!); timers.delete(k); }
      }
    }, { root, threshold: [0, 0.25, 0.5, 0.75, 1] });
    root.querySelectorAll('[data-k]').forEach((n) => io.observe(n));
    const t = setInterval(flush, 10_000);
    return () => { io.disconnect(); timers.forEach(clearTimeout); clearInterval(t); flush(); };
  }, [ready, ids, st.theme, st.translation]);

  // ── Pinch to zoom: the font size is a CSS variable, so text reflows live ──
  const sizeRef = useRef(st.size);
  sizeRef.current = st.size;
  // The live pinch writes --qfs straight to the DOM, so it has to apply the
  // theme's scale too or the text jumps when the gesture ends.
  const scaleRef = useRef(1);
  scaleRef.current = FONT_SCALE[st.theme] ?? 1;
  const pinched = useRef(0);
  useEffect(() => {
    const sc = scrollRef.current; if (!sc) return;
    let d0 = 0, base = 0, live = 0, anchor: HTMLElement | null = null;
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const startPinch = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      d0 = dist(e); base = live = sizeRef.current;
      const r = sc.getBoundingClientRect();
      const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      anchor = (document.elementFromPoint(r.left + r.width / 2, cy) as HTMLElement | null)?.closest('[data-k]') as HTMLElement | null;
    };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || !d0) return;
      e.preventDefault();
      const next = Math.round(clamp(base * (dist(e) / d0), MIN_SIZE, MAX_SIZE));
      if (next === live) return;
      live = next;
      sc.style.setProperty('--qfs', `${(live * scaleRef.current).toFixed(2)}px`);
      anchor?.scrollIntoView({ block: 'center' });
    };
    const end = (e: TouchEvent) => {
      if (!d0 || e.touches.length >= 2) return;
      d0 = 0; pinched.current = Date.now();
      if (live !== sizeRef.current) update({ size: live });
    };
    sc.addEventListener('touchstart', startPinch, { passive: true });
    sc.addEventListener('touchmove', move, { passive: false });
    sc.addEventListener('touchend', end); sc.addEventListener('touchcancel', end);
    return () => { sc.removeEventListener('touchstart', startPinch); sc.removeEventListener('touchmove', move); sc.removeEventListener('touchend', end); sc.removeEventListener('touchcancel', end); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // ── Audio ──
  const [playing, setPlaying] = useState<Pos | null>(null);
  const [surahPlaying, setSurahPlaying] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [repeat, setRepeat] = useState<number>(() => loadList('quran:repeat', 1));
  const [delay, setDelay] = useState<number>(() => loadList('quran:delay', 0));
  const reqRef = useRef(0);
  const blobRef = useRef<string | null>(null);
  const delayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playRef = useRef<(p: Pos, rep?: number) => void>(() => {});
  const reciter = RECITERS.find((r) => r.id === reciterId) || RECITERS[0];
  const audioOn = playing !== null || surahPlaying !== null;

  const dropBlob = () => { if (blobRef.current) { try { URL.revokeObjectURL(blobRef.current); } catch { /* noop */ } blobRef.current = null; } };
  const stopAudio = () => {
    reqRef.current++;
    if (delayTimer.current) clearTimeout(delayTimer.current);
    const a = getAudio();
    try { a.pause(); a.onended = null; a.onerror = null; a.removeAttribute('src'); a.load(); } catch { /* noop */ }
    dropBlob(); setBusy(false); setPlaying(null); setSurahPlaying(null); setPaused(false);
  };
  const nextPos = (p: Pos): Pos | null => {
    const count = SURAHS[p.s - 1].total_verses;
    if (p.a < count) return { s: p.s, a: p.a + 1 };
    return p.s < 114 ? { s: p.s + 1, a: 1 } : null;
  };
  const prevPos = (p: Pos): Pos | null => (p.a > 1 ? { s: p.s, a: p.a - 1 } : p.s > 1 ? { s: p.s - 1, a: SURAHS[p.s - 2].total_verses } : null);

  const playAyah = async (p: Pos, rep = 1) => {
    const req = ++reqRef.current;
    if (delayTimer.current) clearTimeout(delayTimer.current);
    setBusy(true);
    try {
      const a = getAudio();
      a.pause(); dropBlob();
      const off = await getBlobUrl('qaudio', `${reciter.id}|${p.s}|${p.a}`).catch(() => null);
      if (req !== reqRef.current) { if (off) URL.revokeObjectURL(off); return; }
      if (off) blobRef.current = off;
      a.src = off || ayahUrl(reciter.base, p.s, p.a);
      a.playbackRate = rate;
      a.onended = () => {
        if (req !== reqRef.current) return;
        const go = () => {
          if (req !== reqRef.current) return;
          if (rep < repeat) { playRef.current(p, rep + 1); return; }
          const nx = nextPos(p);
          if (nx) playRef.current(nx); else stopAudio();
        };
        if (delay > 0) delayTimer.current = setTimeout(go, delay * 1000); else go();
      };
      a.onerror = () => { if (req === reqRef.current) { stopAudio(); flash(A('تعذّر تشغيل الصوت — تحقق من الإنترنت', 'Audio failed — check your internet')); } };
      await a.play();
      if (req !== reqRef.current) return;
      setSurahPlaying(null); setPaused(false); setPlaying(p); setSel(p);
      if (rep === 1) logQuranRead({ surah: p.s, ayahs: [p.a], listened: p.s });
      setIds((l) => (l.includes(p.s) ? l : p.s === l[l.length - 1] + 1 ? [...l, p.s] : [p.s]));
    } catch { if (req === reqRef.current) stopAudio(); }
    finally { if (req === reqRef.current) setBusy(false); }
  };
  playRef.current = playAyah;

  const playSurah = async (s: number) => {
    const req = ++reqRef.current;
    setBusy(true);
    try {
      const a = getAudio();
      a.pause(); dropBlob();
      const off = await getBlobUrl('qaudio', `${reciter.id}|${s}|surah`).catch(() => null);
      if (req !== reqRef.current) { if (off) URL.revokeObjectURL(off); return; }
      if (off) blobRef.current = off;
      a.src = off || surahUrl(reciter.base, s);
      a.playbackRate = rate;
      a.onended = () => { if (req !== reqRef.current) return; if (s < 114) { goTo({ s: s + 1, a: 1 }); playSurah(s + 1); } else stopAudio(); };
      a.onerror = () => { if (req === reqRef.current) { stopAudio(); flash(A('تعذّر تشغيل الصوت — تحقق من الإنترنت', 'Audio failed — check your internet')); } };
      await a.play();
      if (req !== reqRef.current) return;
      logQuranRead({ listened: s });
      setPlaying(null); setPaused(false); setSurahPlaying(s);
    } catch { if (req === reqRef.current) stopAudio(); }
    finally { if (req === reqRef.current) setBusy(false); }
  };

  const startFrom = (p: Pos) => (reciter.mode === 'surah' ? playSurah(p.s) : playAyah(p));
  const togglePlay = () => {
    if (!audioOn) { askReciter(sel || cur); return; }
    const a = getAudio();
    if (paused) { a.play().then(() => setPaused(false)).catch(() => {}); } else { a.pause(); setPaused(true); }
  };
  const step = (dir: 1 | -1) => {
    const from = playing || sel || cur;
    const p = dir === 1 ? nextPos(from) : prevPos(from);
    if (p && reciter.mode === 'ayah') playAyah(p);
  };
  const cycleRate = () => { const nx = rate >= 1.5 ? 0.75 : rate >= 1.25 ? 1.5 : rate >= 1 ? 1.25 : 1; setRate(nx); try { localStorage.setItem('quran:rate', String(nx)); } catch { /* noop */ } };
  useEffect(() => { try { getAudio().playbackRate = rate; } catch { /* noop */ } }, [rate]);
  useEffect(() => () => stopAudio(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // Play always goes through the reciter list first; playback starts once the
  // chosen reciter has been applied (next render).
  const pendingPlay = useRef<Pos | null>(null);
  const askFrom = useRef<Pos | null>(null);
  const askReciter = (p: Pos) => { askFrom.current = p; setPanel('reciter'); };
  const pickReciter = (id: string) => {
    const p = askFrom.current || playing || (surahPlaying ? { s: surahPlaying, a: 1 } : null) || sel || cur;
    askFrom.current = null;
    stopAudio(); setReciterId(id);
    try { localStorage.setItem('quran:reciter', id); } catch { /* noop */ }
    pendingPlay.current = p; setPanel(null);
  };
  useEffect(() => {
    const p = pendingPlay.current;
    if (!p || panel === 'reciter') return;
    pendingPlay.current = null; startFrom(p);
  });
  useEffect(() => { save('quran:repeat', repeat); save('quran:delay', delay); }, [repeat, delay]);

  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoPlay || autoStarted.current || !ready) return;
    autoStarted.current = true; startFrom(start);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlay, ready]);

  // Lock-screen / notification controls.
  useEffect(() => {
    const ms: any = (typeof navigator !== 'undefined' && (navigator as any).mediaSession) || null;
    if (!ms) return;
    if (!audioOn) { try { ms.playbackState = 'none'; ms.metadata = null; } catch { /* noop */ } return; }
    try {
      const s = playing ? playing.s : surahPlaying!;
      const title = playing ? `${SURAHS[s - 1].transliteration} · Ayah ${playing.a}` : SURAHS[s - 1].transliteration;
      if (typeof (window as any).MediaMetadata === 'function') ms.metadata = new (window as any).MediaMetadata({ title, artist: reciter.name, album: 'Quran & Azan' });
      ms.playbackState = paused ? 'paused' : 'playing';
      ms.setActionHandler('play', () => { getAudio().play().then(() => setPaused(false)).catch(() => {}); });
      ms.setActionHandler('pause', () => { try { getAudio().pause(); setPaused(true); } catch { /* noop */ } });
      ms.setActionHandler('stop', () => stopAudio());
      ms.setActionHandler('nexttrack', () => step(1));
      ms.setActionHandler('previoustrack', () => step(-1));
    } catch { /* noop */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, surahPlaying, paused, reciter.id]);

  // ── Highlights (applied straight to the DOM; see SurahBlock) ──
  useEffect(() => {
    const sc = scrollRef.current; if (!sc || !ready) return;
    sc.querySelectorAll('.qa.sel,.qa.play').forEach((n) => n.classList.remove('sel', 'play'));
    if (sel) el(sel)?.classList.add('sel');
    if (playing) {
      const n = el(playing);
      if (n) { n.classList.add('play'); n.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, playing, ready, ids, st.theme, st.translation]);

  // ── Autoscroll ──
  const [auto, setAuto] = useState(false);
  const [autoSpeed, setAutoSpeed] = useState<number>(() => loadList('quran:autoSpeed', 3));
  useEffect(() => {
    if (!auto) return;
    const sc = scrollRef.current; if (!sc) return;
    let raf = 0, last = performance.now(), acc = 0;
    const tick = (t: number) => {
      acc += ((t - last) / 1000) * autoSpeed * 9; last = t;
      if (acc >= 1) { const px = Math.floor(acc); acc -= px; sc.scrollTop += px; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [auto, autoSpeed]);
  useEffect(() => { save('quran:autoSpeed', autoSpeed); }, [autoSpeed]);

  // ── Keep the screen on while reading ──
  const wakeOk = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  useEffect(() => {
    if (!st.awake || !wakeOk) return;
    let lock: any = null, dead = false;
    const get = () => (navigator as any).wakeLock.request('screen').then((l: any) => { if (dead) l.release(); else lock = l; }).catch(() => {});
    get();
    const vis = () => { if (document.visibilityState === 'visible') get(); };
    document.addEventListener('visibilitychange', vis);
    return () => { dead = true; document.removeEventListener('visibilitychange', vis); try { lock?.release(); } catch { /* noop */ } };
  }, [st.awake, wakeOk]);

  // ── Taps ──
  const longPress = useRef(0);
  const onTap = (e: React.MouseEvent) => {
    if (Date.now() - pinched.current < 350 || Date.now() - longPress.current < 600) return;
    const hit = (e.target as HTMLElement).closest('[data-k]') as HTMLElement | null;
    if (hit) {
      const [s, a] = hit.dataset.k!.split(':').map(Number);
      if (st.hifz) { hit.classList.toggle('rv'); setSel({ s, a }); return; }
      setSel({ s, a });
    }
    if (auto) { setAuto(false); setChrome(true); return; }
    setChrome((c) => !c);
  };
  const onLong = (e: React.MouseEvent) => {
    const hit = (e.target as HTMLElement).closest('[data-k]') as HTMLElement | null;
    if (!hit) return;
    e.preventDefault();
    longPress.current = Date.now();
    const [s, a] = hit.dataset.k!.split(':').map(Number);
    setSel({ s, a }); setChrome(true); setPanel('ayah');
  };

  // ── Bookmarks / share ──
  const target = sel || cur;
  const isMarked = (p: Pos) => bookmarks.some((b) => b.s === p.s && b.a === p.a);
  const toggleBookmark = (p: Pos) => {
    const nx = isMarked(p) ? bookmarks.filter((b) => !(b.s === p.s && b.a === p.a)) : [{ ...p, t: Date.now() }, ...bookmarks];
    setBookmarks(nx); save('quran:bookmarks', nx);
    flash(isMarked(p) ? A('أُزيلت العلامة', 'Bookmark removed') : A('أُضيفت العلامة', 'Bookmark added'));
  };
  const setReading = (p: Pos) => { setReadMark(p); save('quran:readMark', p); flash(A('حُفظ موضع القراءة', 'Reading bookmark saved')); };
  const shareText = (p: Pos) => { const v = verse(p); return v ? `${v.a}\n\n${v.t}\n\n— ${SURAHS[p.s - 1].transliteration} ${p.s}:${p.a}` : ''; };
  const share = async (p: Pos) => {
    const text = shareText(p); if (!text) return;
    try { if (navigator.share) { await navigator.share({ text }); return; } } catch { return; }
    copy(p);
  };
  const copy = async (p: Pos) => {
    try { await navigator.clipboard.writeText(shareText(p)); flash(A('نُسخت الآية', 'Ayah copied')); } catch { flash(A('تعذّر النسخ', 'Could not copy')); }
  };

  // ── Tafsir (edition is chosen on the surah list) ──
  const [tafsir, setTafsir] = useState<{ p: Pos; text: string | null } | null>(null);
  const tafsirMeta = TAFSIRS.find((t) => t.slug === tafsirSlug) || null;
  const tafsirFor = useRef<Pos | null>(null);
  const askTafsir = (p: Pos) => { tafsirFor.current = p; setPanel('tafsirPick'); };
  const pickTafsir = (slug: string) => {
    setTafsirSlug(slug);
    try { localStorage.setItem('quran:tafsir', slug); } catch { /* noop */ }
    openTafsir(tafsirFor.current || sel || cur, slug);
  };
  const openTafsir = async (p: Pos, slug: string | null = tafsirSlug) => {
    setPanel('tafsir'); setTafsir({ p, text: null });
    if (!slug) return;
    let text = '';
    try {
      const saved = await getJSON<Record<number, string>>('qtafsir', tafKey(slug, p.s)).catch(() => null);
      text = saved?.[p.a]?.trim() ? saved[p.a] : await fetchAyahTafsir(slug, p.s, p.a);
    } catch { text = ''; }
    setTafsir((t) => (t && t.p.s === p.s && t.p.a === p.a ? { p, text } : t));
  };

  // ── Search ──
  const [query, setQuery] = useState('');
  const bareIndex = useRef<string[][] | null>(null);
  const results = useMemo(() => {
    const q = query.trim();
    if (!quran || q.length < 2) return [];
    const isAr = /[؀-ۿ]/.test(q);
    if (isAr && !bareIndex.current) bareIndex.current = quran.map((s) => s.verses.map((v) => bare(v.a)));
    const needle = isAr ? bare(q) : q.toLowerCase();
    const out: Pos[] = [];
    for (const s of quran) {
      for (const v of s.verses) {
        const hay = isAr ? bareIndex.current![s.id - 1][v.n - 1] : v.t.toLowerCase();
        if (hay.includes(needle)) { out.push({ s: s.id, a: v.n }); if (out.length >= 80) return out; }
      }
    }
    return out;
  }, [query, quran]);

  // ── Go to ──
  const [gotoTab, setGotoTab] = useState<'surah' | 'juz'>('surah');
  const [gotoSurah, setGotoSurah] = useState(cur.s);
  const [gotoAyah, setGotoAyah] = useState('');
  const openGoto = (tab: 'surah' | 'juz') => { setGotoTab(tab); setGotoSurah(cur.s); setGotoAyah(''); setPanel('goto'); };

  // Basmalah shown above each surah = ayah 1:1 of the active script. The IndoPak
  // text ends with a private-use "ayah number" glyph, which a heading must not show.
  const bism = quran ? (st.theme === 'indopak' ? (ip?.[0]?.[0] || '').replace(/[\uE000-\uF8FF]/g, '').trim() : quran[0].verses[0].a) : '';
  const css = useMemo(() => `
    .qr{position:relative;--qfs:${(st.size * (FONT_SCALE[st.theme] ?? 1)).toFixed(2)}px;font-family:${FONT[st.theme]};color:${pal.ink};-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:pan-y}
    .qr section{padding:0 12px}
    .qr-flow{direction:rtl;text-align:justify;text-align-last:center;font-size:var(--qfs);line-height:${st.theme === 'indopak' ? 2.35 : 2.05};word-spacing:.06em}
    .qr .qa{border-radius:6px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
    .qr .qa.sel{background:${pal.hl}}
    .qr .qa.play{background:${pal.hl};box-shadow:0 0 0 1px ${st.bg === 'dark' ? 'rgb(var(--acc))' : '#6ea55f'} inset}
    .qr-title{text-align:center;margin:22px 0 4px}
    .qr-title-ar{font-family:'Amiri Quran','KFGQPC Hafs',serif;font-size:calc(var(--qfs) * 1.25);line-height:1.9;direction:rtl;font-weight:700}
    .qr-title-en{font-family:system-ui,sans-serif;font-size:12px;color:${pal.sub};letter-spacing:.02em}
    .qr-bism{direction:rtl;text-align:center;font-size:calc(var(--qfs) * .92);line-height:2.2;margin-bottom:6px}
    .qr-ruku{text-align:center;font-family:Georgia,serif;font-size:15px;color:${pal.sub};margin:6px 0 10px}
    .qr-row{display:flex;gap:10px;align-items:flex-start;border-top:1px solid ${pal.line};padding:8px 4px}
    .qr-tr{flex:0 0 44%;font-family:Georgia,'Times New Roman',serif;font-size:calc(var(--qfs) * .55 + 2px);line-height:1.45;color:${pal.ink};text-align:left;direction:ltr}
    .qr-ar{flex:1;direction:rtl;text-align:right;font-size:var(--qfs);line-height:${st.theme === 'indopak' ? 2.3 : 2}}
    ${st.hifz ? '.qr .qa:not(.rv){filter:blur(7px);opacity:.75}.qr .qr-row:not(.rv) .qr-tr{filter:blur(7px)}' : ''}
    ${RULES.map((r, i) => `.qr .tj${i}{color:${st.bg === 'dark' && i < 3 ? '#8b949e' : st.bg === 'dark' && (i === 5 || i === 6) ? '#6f8dff' : r[0]}}`).join('')}
    @keyframes qrSpin{to{transform:rotate(360deg)}}
  `, [st.size, st.theme, st.bg, st.hifz, pal]);

  // ── UI bits ──
  const chip: React.CSSProperties = { background: pal.chip, color: pal.barInk, border: `1.5px solid ${st.bg === 'dark' ? '#2f7a4d' : '#6FA341'}`, borderRadius: 9,
    padding: '6px 12px', fontSize: 14, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 };
  const round = (active = false): React.CSSProperties => ({ width: 46, height: 46, borderRadius: '50%', background: active ? 'rgb(var(--acc))' : '#fff', border: '2px solid rgba(255,255,255,.9)',
    boxShadow: '0 1px 4px rgba(0,0,0,.25)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 21, fontWeight: 800, color: active ? '#fff' : '#2f8a48', flexShrink: 0 });
  const Tool: React.FC<{ icon: string; label: string; onClick: () => void; active?: boolean }> = ({ icon, label, onClick, active }) => (
    <button onClick={onClick} style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
      <span style={round(active)}>{icon}</span>
      <span style={{ fontSize: 12, color: pal.barInk, fontWeight: 600, whiteSpace: 'nowrap' }}>{label}</span>
    </button>
  );
  const Row: React.FC<{ icon: string; label: string; sub?: string; onClick: () => void; on?: boolean }> = ({ icon, label, sub, onClick, on }) => (
    <button onClick={onClick} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', background: 'none', border: 'none', padding: '7px 4px', cursor: 'pointer', color: pal.barInk, textAlign: 'start' }}>
      <span style={round(on)}>{icon}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 700 }}>{label}</span>
        {sub && <span style={{ display: 'block', fontSize: 12, opacity: .75 }}>{sub}</span>}
      </span>
    </button>
  );
  const listBtn: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: pal.card, color: pal.ink, border: `1px solid ${pal.line}`,
    borderRadius: 12, padding: '10px 12px', marginBottom: 8, cursor: 'pointer', textAlign: 'start' };
  const pill = (on: boolean): React.CSSProperties => ({ padding: '7px 14px', borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: 'pointer',
    background: on ? 'rgb(var(--acc))' : pal.card, color: on ? '#fff' : pal.ink, border: `1px solid ${on ? 'rgb(var(--acc))' : pal.line}` });
  const Toggle: React.FC<{ on: boolean; label: string; onClick: () => void }> = ({ on, label, onClick }) => (
    <button onClick={onClick} style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: pal.ink }}>
      <span style={{ width: 50, height: 28, borderRadius: 20, background: on ? 'rgb(var(--acc))' : 'rgba(128,128,128,.3)', position: 'relative', transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 25 : 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', transition: 'left .15s', boxShadow: '0 1px 3px rgba(0,0,0,.3)' }} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 600, textAlign: 'center' }}>{label}</span>
    </button>
  );

  const THEMES: { id: Theme; en: string; ar: string; subEn: string; subAr: string }[] = [
    { id: 'indopak', en: 'Indopak', ar: 'هندي باكستاني', subEn: 'Traditional Indo-Pak Quran font', subAr: 'خط المصحف الهندي الباكستاني' },
    { id: 'tajweed', en: 'Mushaf Tajweed', ar: 'مصحف التجويد', subEn: 'Color-coded font for Tajweed', subAr: 'خط ملوّن بأحكام التجويد' },
    { id: 'mushaf', en: 'Mushaf', ar: 'المصحف', subEn: 'Widely used Mushaf font', subAr: 'خط المصحف الشائع' },
    { id: 'uthmanic', en: 'Uthmanic', ar: 'عثماني', subEn: 'Classical Amiri Quran naskh', subAr: 'خط أميري القرآن' },
    { id: 'scheherazade', en: 'Scheherazade', ar: 'شهرزاد', subEn: 'Wide, open naskh — easy on the eyes', subAr: 'نسخ عريض واضح مريح للعين' },
    { id: 'naskh', en: 'Noto Naskh', ar: 'نوتو نسخ', subEn: 'Clean modern naskh', subAr: 'نسخ حديث واضح' },
    { id: 'lateef', en: 'Lateef', ar: 'لطيف', subEn: 'Slim naskh that fits more on a line', subAr: 'نسخ رفيع يسع كلمات أكثر في السطر' },
  ];
  const sampleFor = (t: Theme) => {
    const v = quran?.[0]?.verses[1]; if (!v) return null;
    if (t === 'indopak') return ip?.[0]?.[1] ?? null;
    return t === 'tajweed' ? paint(v.a, taj?.[0]?.[1]) : v.a;
  };
  // Preview needs both optional datasets once the Customize page is open.
  useEffect(() => {
    if (panel !== 'customize') return;
    if (!taj) import('../data/quran/tajweed.json').then((m) => setTaj(((m as any).default ?? m) as number[][][]));
    if (!ip) import('../data/quran/indopak.json').then((m) => setIp(((m as any).default ?? m) as string[][]));
  }, [panel, taj, ip]);

  // Portalled to <body> so the reader covers the app's tab bar (true full screen).
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 900, fontFamily: "'Space Grotesk Variable', system-ui, sans-serif", display: 'flex', flexDirection: 'column', background: pal.page, overflow: 'hidden' }}>
      <style>{css}</style>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: chrome ? '8px 10px' : '4px 10px', paddingTop: `calc(${chrome ? 8 : 4}px + var(--sa-t))`, paddingLeft: 'calc(10px + var(--sa-l))', paddingRight: 'calc(10px + var(--sa-r))', background: pal.bar, color: pal.barInk, flexShrink: 0 }}>
        <button onClick={() => { stopAudio(); onBack(); }} aria-label={A('رجوع', 'Back')}
          style={{ background: 'none', border: 'none', color: pal.barInk, fontSize: 30, lineHeight: 1, cursor: 'pointer', padding: '0 6px', fontWeight: 300 }}>‹</button>
        {chrome ? (
          <>
            <button style={{ ...chip, flex: 1 }} onClick={() => openGoto('juz')}>{A('الجزء', 'JUZ')} {N(juzOf(cur))}</button>
            <span style={{ fontSize: 14, fontWeight: 700, minWidth: 26, textAlign: 'center' }}>{N(cur.a)}</span>
            <button style={{ ...chip, flex: 1.4 }} onClick={() => openGoto('surah')}>{N(cur.s)} {surahName(cur.s).toUpperCase()}</button>
          </>
        ) : (
          <div style={{ flex: 1, display: 'flex', justifyContent: 'space-around', fontSize: 13, fontWeight: 600 }}>
            <span>{A('الجزء', 'JUZ')} {N(juzOf(cur))}</span><span>{N(cur.a)}</span><span>{N(cur.s)} {surahName(cur.s).toUpperCase()}</span>
          </div>
        )}
      </div>

      {/* Text */}
      <div ref={scrollRef} className="qr" onScroll={handleScroll} onClick={onTap} onContextMenu={onLong}
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 120,
          // Readable line length on tablets / landscape; clear of a side notch or nav bar.
          paddingLeft: 'max(var(--sa-l), calc((100% - 820px) / 2))', paddingRight: 'max(var(--sa-r), calc((100% - 820px) / 2))' }}>
        {!ready && <div style={{ textAlign: 'center', padding: 60 }}>
          <span style={{ display: 'inline-block', width: 26, height: 26, borderRadius: '50%', border: '3px solid rgba(var(--acc),.25)', borderTopColor: 'rgb(var(--acc))', animation: 'qrSpin .8s linear infinite' }} />
        </div>}
        {ready && ids[0] > 1 && (
          <div style={{ textAlign: 'center', padding: '10px 0 0' }}>
            <button onClick={() => goTo({ s: ids[0] - 1, a: 1 })} style={{ ...pill(false), fontFamily: 'system-ui, sans-serif' }}>
              ↑ {surahName(ids[0] - 1)}
            </button>
          </div>
        )}
        {ready && ids.map((id) => (
          <SurahBlock key={id} surah={quran![id - 1]} taj={st.theme === 'tajweed' ? taj![id - 1] : null}
            ip={st.theme === 'indopak' ? ip![id - 1] : null} theme={st.theme} translation={st.translation}
            bism={bism} bismRuns={st.theme === 'tajweed' ? taj![0][0] : undefined} lang={lang} />
        ))}
      </div>

      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 22 }}>
      {/* Autoscroll speed strip */}
      {auto && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14,
          padding: '8px 12px', paddingBottom: 'calc(8px + var(--sa-b))', paddingLeft: 'calc(12px + var(--sa-l))', paddingRight: 'calc(12px + var(--sa-r))', background: 'rgba(0,0,0,.72)', color: '#fff', fontSize: 13, fontWeight: 700 }}>
          <button onClick={() => setAutoSpeed((v) => clamp(v - 1, 1, 10))} style={{ ...pill(false), padding: '4px 14px' }}>−</button>
          <span>{A('تمرير تلقائي', 'Autoscroll')} · {N(autoSpeed)}</span>
          <button onClick={() => setAutoSpeed((v) => clamp(v + 1, 1, 10))} style={{ ...pill(false), padding: '4px 14px' }}>+</button>
          <button onClick={() => { setAuto(false); setChrome(true); }} style={{ ...pill(true), padding: '4px 14px' }}>{A('إيقاف', 'Stop')}</button>
        </div>
      )}

      {/* Player */}
      {audioOn && !auto && (
        <div style={{ background: '#000', color: '#fff', padding: '8px 12px 10px', paddingBottom: chrome ? 10 : 'calc(10px + var(--sa-b))', paddingLeft: 'calc(12px + var(--sa-l))', paddingRight: 'calc(12px + var(--sa-r))' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <button onClick={() => setPanel('audio')} aria-label="settings" style={{ background: 'none', border: 'none', color: '#fff', fontSize: 20, cursor: 'pointer' }}>⚙</button>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{reciter.name}</div>
              <div style={{ fontSize: 12, opacity: .7 }}>{playing ? refLabel(playing) : surahName(surahPlaying!)}</div>
            </div>
            <button onClick={stopAudio} aria-label="stop" style={{ background: 'none', border: '2px solid #fff', borderRadius: '50%', width: 28, height: 28, color: '#fff', fontSize: 13, cursor: 'pointer' }}>✕</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around' }}>
            <button onClick={() => setRepeat((r) => (r === 1 ? 2 : r === 2 ? 3 : r === 3 ? 5 : 1))} style={{ background: 'none', border: 'none', color: repeat > 1 ? 'rgb(var(--acc))' : '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer', minWidth: 44 }}>🔁{repeat > 1 ? `×${repeat}` : ''}</button>
            <button onClick={() => step(-1)} disabled={reciter.mode !== 'ayah'} style={{ background: 'none', border: 'none', color: '#fff', fontSize: 22, cursor: 'pointer', opacity: reciter.mode === 'ayah' ? 1 : .3 }}>⏮</button>
            <button onClick={togglePlay} style={{ width: 52, height: 52, borderRadius: '50%', background: '#fff', border: 'none', color: 'rgb(var(--acc))', fontSize: 24, cursor: 'pointer' }}>{busy ? '…' : paused ? '▶' : '⏸'}</button>
            <button onClick={() => step(1)} disabled={reciter.mode !== 'ayah'} style={{ background: 'none', border: 'none', color: '#fff', fontSize: 22, cursor: 'pointer', opacity: reciter.mode === 'ayah' ? 1 : .3 }}>⏭</button>
            <button onClick={cycleRate} style={{ background: 'none', border: 'none', color: '#fff', fontSize: 17, fontWeight: 800, cursor: 'pointer', minWidth: 44 }}>{rate}x</button>
          </div>
        </div>
      )}

      {/* Bottom toolbar */}
      {chrome && !auto && (
        <div style={{ display: 'flex', padding: '6px 4px', paddingBottom: 'calc(6px + var(--sa-b))', paddingLeft: 'calc(4px + var(--sa-l))', paddingRight: 'calc(4px + var(--sa-r))', background: st.bg === 'dark' ? 'rgba(18,48,31,.96)' : 'rgba(156,180,150,.94)' }}>
          <Tool icon={audioOn && !paused ? '⏸' : '▶️'} label={A('تشغيل', 'Play')} onClick={togglePlay} active={audioOn} />
          <Tool icon="⭐" label={A('العلامات', 'Bookmarks')} onClick={() => setPanel('bookmarks')} />
          <Tool icon="⏬" label={A('تمرير', 'Autoscroll')} onClick={() => { setAuto(true); setChrome(false); }} />
          <Tool icon="📚" label={A('التفسير', 'Tafsir')} onClick={() => askTafsir(target)} />
          <Tool icon="ع" label={A('الترجمة', 'Translation')} active={st.translation} onClick={() => { const p = cur; update({ translation: !st.translation }); requestAnimationFrame(() => scrollTo(p)); }} />
          <Tool icon="⋯" label={A('المزيد', 'More')} onClick={() => setPanel('more')} />
        </div>
      )}

      </div>

      {toast && <div style={{ position: 'absolute', left: '50%', bottom: 150, transform: 'translateX(-50%)', zIndex: 60, background: 'rgba(0,0,0,.82)', color: '#fff',
        padding: '8px 16px', borderRadius: 20, fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>{toast}</div>}

      {/* More */}
      {panel === 'more' && (
        <div onClick={() => setPanel(null)} style={{ position: 'absolute', inset: 0, zIndex: 40 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ position: 'absolute', top: 0, bottom: 0, [lang === 'ar' ? 'left' : 'right']: 0, width: '56%', minWidth: 210,
            background: st.bg === 'dark' ? 'rgba(18,48,31,.97)' : 'rgba(170,186,160,.97)', overflowY: 'auto', boxShadow: '-4px 0 16px rgba(0,0,0,.2)',
            padding: '12px 12px 20px', paddingTop: 'calc(40px + var(--sa-t))', [lang === 'ar' ? 'paddingLeft' : 'paddingRight']: `calc(12px + var(--sa-${lang === 'ar' ? 'l' : 'r'}))`,
            paddingBottom: 'calc(20px + var(--sa-b))' }}>
            <Row icon="✏️" label={A('تخصيص', 'Customize')} sub={A('الخطوط والألوان', 'Fonts & themes')} onClick={() => setPanel('customize')} />
            <Row icon="🎨" label={A('التجويد', 'Tajweed')} sub={A('دليل الألوان', 'Colour guide')} onClick={() => setPanel('legend')} />
            <Row icon="🔖" label={A('علامة القراءة', 'Reading Bookmark')} sub={readMark ? refLabel(readMark) : A('لم تُحفظ بعد', 'Not set yet')}
              onClick={() => (readMark ? goTo(readMark) : (setReading(target), setPanel(null)))} />
            <Row icon={isMarked(target) ? '⭐' : '☆'} label={isMarked(target) ? A('إزالة العلامة', 'Remove Bookmark') : A('إضافة علامة', 'Add Bookmark')} sub={refLabel(target)}
              onClick={() => { toggleBookmark(target); setPanel(null); }} />
            <Row icon="📖" label={A('انتقال إلى', 'Go to')} onClick={() => openGoto('surah')} />
            <Row icon="🔍" label={A('بحث', 'Search')} onClick={() => setPanel('search')} />
            <Row icon="📤" label={A('مشاركة', 'Share')} sub={refLabel(target)} onClick={() => { setPanel(null); share(target); }} />
            <Row icon="🎧" label={A('إعدادات التلاوة', 'Recitation settings')} sub={reciter.name} onClick={() => setPanel('audio')} />
            <Row icon="🧠" label={A('الحفظ', 'Hifz')} sub={st.hifz ? A('مفعّل — اضغط الآية لإظهارها', 'On — tap an ayah to reveal') : A('إخفاء الآيات للمراجعة', 'Hide ayahs to test yourself')}
              on={st.hifz} onClick={() => { update({ hifz: !st.hifz }); setPanel(null); }} />
            <Row icon="‹" label={A('خروج', 'Exit')} onClick={() => { stopAudio(); onBack(); }} />
          </div>
        </div>
      )}

      {/* Customize */}
      {panel === 'customize' && (
        <Sheet title={A('خط القرآن — السمات', 'Quran Font - Themes')} onClose={() => setPanel(null)} pal={pal} full>
          <div style={{ background: pal.card, border: `1px solid ${pal.line}`, borderRadius: 18, overflow: 'hidden', marginBottom: 14 }}>
            {THEMES.map((t) => {
              const on = st.theme === t.id;
              return (
                <button key={t.id} onClick={() => { const p = cur; update({ theme: t.id }); pendingJump.current = p; setIds((l) => [...l]); }}
                  style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', padding: 10, cursor: 'pointer', textAlign: 'start',
                    background: on ? 'rgba(var(--acc),.1)' : 'transparent', border: 'none', borderBottom: `1px solid ${pal.line}`, color: pal.ink }}>
                  <span style={{ flex: '0 0 46%', minWidth: 0, height: 62, borderRadius: 14, border: `${on ? 2 : 1}px solid ${on ? 'rgb(var(--acc))' : pal.line}`, background: st.bg === 'dark' ? '#0d1117' : '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', direction: 'rtl', fontFamily: FONT[t.id], fontSize: 21, whiteSpace: 'nowrap', padding: '0 6px' }}
                    className="qr" >
                    <span>{sampleFor(t.id) ?? '…'}</span>
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>{A(t.ar, t.en)}</span>
                    <span style={{ display: 'block', fontSize: 13, color: pal.sub }}>{A(t.subAr, t.subEn)}</span>
                  </span>
                  {on && <span style={{ color: 'rgb(var(--acc))', fontSize: 20, fontWeight: 900 }}>✓</span>}
                </button>
              );
            })}
          </div>

          <div style={{ background: pal.card, border: `1px solid ${pal.line}`, borderRadius: 18, padding: '14px 8px', marginBottom: 14, display: 'flex', gap: 4 }}>
            <Toggle on={st.translation} label={A('الترجمة', 'Translation')} onClick={() => update({ translation: !st.translation })} />
            <Toggle on={st.hifz} label={A('وضع الحفظ', 'Hifz mode')} onClick={() => update({ hifz: !st.hifz })} />
            {wakeOk && <Toggle on={st.awake} label={A('إبقاء الشاشة', 'Keep screen on')} onClick={() => update({ awake: !st.awake })} />}
          </div>

          <div style={{ background: pal.card, border: `1px solid ${pal.line}`, borderRadius: 18, padding: 14, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{A('حجم الخط', 'Text size')}</span>
              <span style={{ fontSize: 13, color: pal.sub }}>{N(st.size)}</span>
            </div>
            <input type="range" min={MIN_SIZE} max={MAX_SIZE} value={st.size} onChange={(e) => update({ size: +e.target.value })} style={{ width: '100%', accentColor: 'rgb(var(--acc))' }} />
            <div style={{ fontSize: 12, color: pal.sub, marginTop: 6 }}>{A('أو قرّب وبعّد بإصبعين داخل القراءة.', 'Or pinch with two fingers while reading.')}</div>
          </div>

          <div style={{ background: pal.card, border: `1px solid ${pal.line}`, borderRadius: 18, padding: 14, marginBottom: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>{A('لون الصفحة', 'Page colour')}</div>
            <div style={{ display: 'flex', gap: 10 }}>
              {(['light', 'sepia', 'dark'] as Bg[]).map((b) => (
                <button key={b} onClick={() => update({ bg: b })} style={{ flex: 1, padding: '12px 0', borderRadius: 12, cursor: 'pointer', fontSize: 13, fontWeight: 700,
                  background: PALETTE[b].page, color: PALETTE[b].ink, border: `2px solid ${st.bg === b ? 'rgb(var(--acc))' : PALETTE[b].line}` }}>
                  {b === 'light' ? A('فاتح', 'Light') : b === 'sepia' ? A('ورقي', 'Sepia') : A('داكن', 'Dark')}
                </button>
              ))}
            </div>
          </div>

          <div style={{ fontSize: 12, color: pal.sub, lineHeight: 1.6 }}>
            {A('النص الهندي الباكستاني وخطه: أيمن صديقي ور. صديقة — QuranWBW.com و Quran.com. ألوان التجويد: Quran.com. خط المصحف: مجمع الملك فهد.',
              'IndoPak text & font by Ayman Siddiqui and R. Siddiqua for QuranWBW.com and Quran.com. Tajweed colouring from Quran.com. Mushaf font: King Fahd Complex (KFGQPC).')}
          </div>
        </Sheet>
      )}

      {/* Tajweed legend */}
      {panel === 'legend' && (
        <Sheet title={A('ألوان التجويد', 'Tajweed colours')} onClose={() => setPanel(null)} pal={pal}>
          {st.theme !== 'tajweed' && (
            <button onClick={() => { const p = cur; update({ theme: 'tajweed' }); pendingJump.current = p; setIds((l) => [...l]); }} style={{ ...listBtn, justifyContent: 'center', background: 'rgb(var(--acc))', color: '#fff', fontWeight: 800 }}>
              {A('تفعيل مصحف التجويد', 'Switch to Mushaf Tajweed')}
            </button>
          )}
          {LEGEND.map((i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 2px' }}>
              <span style={{ width: 22, height: 22, borderRadius: 6, background: RULES[i][0], flexShrink: 0 }} />
              <span style={{ fontSize: 14, fontWeight: 600 }}>{A(RULES[i][2], RULES[i][1])}</span>
            </div>
          ))}
        </Sheet>
      )}

      {/* Bookmarks */}
      {panel === 'bookmarks' && (
        <Sheet title={A('العلامات', 'Bookmarks')} onClose={() => setPanel(null)} pal={pal}>
          <button onClick={() => toggleBookmark(target)} style={{ ...listBtn, justifyContent: 'center', fontWeight: 800 }}>
            {isMarked(target) ? '★' : '☆'} {isMarked(target) ? A('إزالة', 'Remove') : A('إضافة', 'Add')} · {refLabel(target)}
          </button>
          {readMark && (
            <button onClick={() => goTo(readMark)} style={listBtn}>
              <span style={{ fontSize: 18 }}>🔖</span>
              <span style={{ flex: 1 }}><b>{A('علامة القراءة', 'Reading bookmark')}</b><br /><span style={{ fontSize: 12, color: pal.sub }}>{refLabel(readMark)}</span></span>
            </button>
          )}
          {bookmarks.length === 0 && <p style={{ textAlign: 'center', color: pal.sub, fontSize: 13, padding: 16 }}>{A('لا توجد علامات بعد.', 'No bookmarks yet.')}</p>}
          {bookmarks.map((b) => (
            <div key={keyOf(b.s, b.a)} style={{ ...listBtn, cursor: 'default' }}>
              <button onClick={() => goTo(b)} style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', color: pal.ink, textAlign: 'start', cursor: 'pointer', padding: 0 }}>
                <b>⭐ {refLabel(b)}</b>
                <span style={{ display: 'block', fontSize: 12, color: pal.sub, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{verse(b)?.t}</span>
              </button>
              <button onClick={() => toggleBookmark(b)} aria-label="delete" style={{ background: 'none', border: 'none', fontSize: 16, cursor: 'pointer', color: pal.sub }}>🗑</button>
            </div>
          ))}
        </Sheet>
      )}

      {/* Go to */}
      {panel === 'goto' && (
        <Sheet title={A('انتقال إلى', 'Go to')} onClose={() => setPanel(null)} pal={pal}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <button style={pill(gotoTab === 'surah')} onClick={() => setGotoTab('surah')}>{A('السورة', 'Surah')}</button>
            <button style={pill(gotoTab === 'juz')} onClick={() => setGotoTab('juz')}>{A('الجزء', 'Juz')}</button>
          </div>
          {gotoTab === 'surah' ? (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
                <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{N(gotoSurah)}. {surahName(gotoSurah)}</span>
                <input value={gotoAyah} onChange={(e) => setGotoAyah(e.target.value.replace(/\D/g, ''))} inputMode="numeric"
                  placeholder={`${A('آية', 'Ayah')} 1–${SURAHS[gotoSurah - 1].total_verses}`}
                  style={{ width: 110, padding: '8px 10px', borderRadius: 10, border: `1px solid ${pal.line}`, background: pal.card, color: pal.ink, fontSize: 14 }} />
                <button style={pill(true)} onClick={() => goTo({ s: gotoSurah, a: clamp(Number(gotoAyah) || 1, 1, SURAHS[gotoSurah - 1].total_verses) })}>{A('اذهب', 'Go')}</button>
              </div>
              {SURAHS.map((s) => (
                <button key={s.id} onClick={() => setGotoSurah(s.id)} onDoubleClick={() => goTo({ s: s.id, a: 1 })}
                  style={{ ...listBtn, borderColor: gotoSurah === s.id ? 'rgb(var(--acc))' : pal.line, background: gotoSurah === s.id ? 'rgba(var(--acc),.1)' : pal.card }}>
                  <span style={{ width: 30, fontWeight: 800, color: 'rgb(var(--acc))' }}>{N(s.id)}</span>
                  <span style={{ flex: 1 }}>{s.transliteration}<span style={{ display: 'block', fontSize: 12, color: pal.sub }}>{N(s.total_verses)} {A('آية', 'ayahs')}</span></span>
                  <span style={{ fontFamily: "'Amiri Quran', serif", fontSize: 18 }}>{s.name}</span>
                </button>
              ))}
            </>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {JUZ.map(([s, a], i) => (
                <button key={i} onClick={() => goTo({ s, a })} style={{ ...listBtn, marginBottom: 0, flexDirection: 'column', gap: 2, alignItems: 'center',
                  borderColor: juzOf(cur) === i + 1 ? 'rgb(var(--acc))' : pal.line }}>
                  <b>{A('الجزء', 'Juz')} {N(i + 1)}</b>
                  <span style={{ fontSize: 12, color: pal.sub }}>{surahName(s)} {N(a)}</span>
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}

      {/* Search */}
      {panel === 'search' && (
        <Sheet title={A('بحث في القرآن', 'Search the Quran')} onClose={() => setPanel(null)} pal={pal} full>
          <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={A('كلمة عربية أو إنجليزية…', 'Arabic or English word…')}
            style={{ width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 12, border: `1px solid ${pal.line}`, background: pal.card, color: pal.ink, fontSize: 15, marginBottom: 12 }} />
          {query.trim().length >= 2 && (
            <div style={{ fontSize: 12, color: pal.sub, marginBottom: 8 }}>
              {results.length >= 80 ? A('أول ٨٠ نتيجة', 'First 80 results') : `${N(results.length)} ${A('نتيجة', 'results')}`}
            </div>
          )}
          {results.map((p) => {
            const v = verse(p)!;
            return (
              <button key={keyOf(p.s, p.a)} onClick={() => goTo(p)} style={{ ...listBtn, flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
                <b style={{ fontSize: 13, color: 'rgb(var(--acc))' }}>{refLabel(p)}</b>
                <span style={{ fontFamily: FONT.mushaf, direction: 'rtl', textAlign: 'right', fontSize: 19, lineHeight: 1.9 }}>{v.a}</span>
                <span style={{ fontSize: 13, color: pal.sub }}>{v.t}</span>
              </button>
            );
          })}
        </Sheet>
      )}

      {/* Ayah actions (long-press) */}
      {panel === 'ayah' && sel && (
        <Sheet title={refLabel(sel)} onClose={() => setPanel(null)} pal={pal}>
          {<button style={listBtn} onClick={() => askReciter(sel)}>▶️ {A('تشغيل من هنا', 'Play from here')}</button>}
          <button style={listBtn} onClick={() => { toggleBookmark(sel); setPanel(null); }}>{isMarked(sel) ? '★' : '☆'} {isMarked(sel) ? A('إزالة العلامة', 'Remove bookmark') : A('إضافة علامة', 'Add bookmark')}</button>
          <button style={listBtn} onClick={() => { setReading(sel); setPanel(null); }}>🔖 {A('تعيين كعلامة القراءة', 'Set as reading bookmark')}</button>
          <button style={listBtn} onClick={() => askTafsir(sel)}>📚 {A('التفسير', 'Tafsir')}</button>
          <button style={listBtn} onClick={() => { setPanel(null); share(sel); }}>📤 {A('مشاركة', 'Share')}</button>
          <button style={listBtn} onClick={() => { setPanel(null); copy(sel); }}>📋 {A('نسخ', 'Copy')}</button>
        </Sheet>
      )}

      {/* Tafsir */}
      {panel === 'tafsir' && tafsir && (
        <Sheet title={`${A('التفسير', 'Tafsir')} · ${refLabel(tafsir.p)}`} onClose={() => setPanel(null)} pal={pal}>
          <div style={{ fontFamily: FONT.mushaf, direction: 'rtl', textAlign: 'right', fontSize: 22, lineHeight: 2, marginBottom: 10 }}>{verse(tafsir.p)?.a}</div>
          <div style={{ fontSize: 13.5, color: pal.sub, marginBottom: 12, paddingBottom: 12, borderBottom: `1px solid ${pal.line}` }}>{verse(tafsir.p)?.t}</div>
          <button style={{ ...listBtn, justifyContent: 'space-between' }} onClick={() => askTafsir(tafsir.p)}>
            <b style={{ color: 'rgb(var(--acc))' }}>{tafsirMeta ? `${tafsirMeta.name} · ${tafsirMeta.lang}` : A('اختر تفسيراً', 'Choose a tafsir')}</b>
            <span style={{ fontSize: 12, color: pal.sub }}>{A('تغيير', 'Change')} ›</span>
          </button>
          {!tafsirSlug ? null : tafsir.text === null ? (
            <p style={{ fontSize: 13.5, color: pal.sub }}>{A('جارٍ التحميل…', 'Loading…')}</p>
          ) : tafsir.text ? (
            <>
              <div style={{ fontSize: 14.5, lineHeight: 1.75, whiteSpace: 'pre-line', direction: tafsirMeta?.rtl ? 'rtl' : 'ltr' }}>{htmlToText(tafsir.text)}</div>
            </>
          ) : (
            <p style={{ fontSize: 13.5, color: pal.sub }}>{A('لا يوجد تفسير لهذه الآية، أو لا يوجد اتصال بالإنترنت.', 'No tafsir for this ayah, or no internet connection.')}</p>
          )}
        </Sheet>
      )}

      {/* Audio settings */}
      {panel === 'audio' && (
        <Sheet title={A('إعدادات التلاوة', 'Recitation settings')} onClose={() => setPanel(null)} pal={pal}>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>{A('التوقف بين الآيات', 'Aya delay')} · {delay ? `${N(delay)} ${A('ث', 's')}` : A('بدون', 'No delay')}</div>
          <input type="range" min={0} max={10} value={delay} onChange={(e) => setDelay(+e.target.value)} style={{ width: '100%', accentColor: 'rgb(var(--acc))', marginBottom: 14 }} />
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>{A('تكرار كل آية', 'Repeat each ayah')}</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            {[1, 2, 3, 5].map((n) => <button key={n} style={pill(repeat === n)} onClick={() => setRepeat(n)}>×{N(n)}</button>)}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 6 }}>{A('القارئ', 'Reciter')}</div>
          <button style={{ ...listBtn, justifyContent: 'space-between' }} onClick={() => { askFrom.current = null; setPanel('reciter'); }}>
            <span><b>{reciter.name}</b><span style={{ display: 'block', fontSize: 12, color: pal.sub }}>
              {reciter.style === 'Warsh' ? A('ورش', 'Warsh') : A('حفص', 'Hafs')} · {reciter.mode === 'ayah' ? A('آية بآية', 'Verse by verse') : A('السورة كاملة', 'Full surah')}</span></span>
            <span style={{ fontSize: 12, color: pal.sub }}>{A('تغيير', 'Change')} ›</span>
          </button>
        </Sheet>
      )}

      {panel === 'reciter' && <ReciterPicker lang={lang} reciterId={reciterId} onPick={pickReciter} onClose={() => { askFrom.current = null; setPanel(null); }} />}
      {panel === 'tafsirPick' && <TafsirPicker lang={lang} tafsirSlug={tafsirSlug} onPick={pickTafsir} onClose={() => setPanel(null)} />}
    </div>,
    document.body,
  );
};
