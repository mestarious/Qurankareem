// Colour-coded 16-line Quran — parah-by-parah PDF library.
// 30 Juz downloaded together with one button, cached in IndexedDB.
// Folder must be shared as "Anyone with the link → Viewer" on Google Drive.
import React, { useEffect, useRef, useState } from 'react';
import { uiLang, numHelper } from '../i18n';
import { Capacitor } from '@capacitor/core';
import { CapacitorHttp } from '@capacitor/core';
import { Icon } from '../components/Icons';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { safePad, useBarIcons } from '../utils/safeArea';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const GREEN = '#059B52';
const GOLD  = '#FAC775';

// ── Parah metadata ───────────────────────────────────────────────────────────
export interface ParahInfo {
  num: number;
  ar: string;
  en: string;
  driveId: string;
  sizeMb: number;
}

export const PARAH_DATA: ParahInfo[] = [
  { num:  1, ar: 'الم',            en: 'Alif Lam Mim',       driveId: '1Dtn8EgKm_FNI77NUOs9cougeiGoYJHY6', sizeMb: 5.4 },
  { num:  2, ar: 'سيقول',          en: 'Sayaqool',            driveId: '1zkalSYJW6M7WY3vc_40SIZ24mDKIMC_Y', sizeMb: 5.0 },
  { num:  3, ar: 'تلك الرسل',      en: 'Tilkal Rusul',        driveId: '16GPDFehQUmWkUAK0kY_l4NBV0edfhY51', sizeMb: 4.7 },
  { num:  4, ar: 'لن تنالوا',      en: 'Lan Tanaloo',         driveId: '1GMzOr4WxnrmpdssDDTRCCTKNYhj9GNTq', sizeMb: 4.8 },
  { num:  5, ar: 'والمحصنات',      en: 'Wal Mohsanat',        driveId: '1GH2txtvTTsbSfuDGY4uViws_ZV3xFA0p', sizeMb: 4.7 },
  { num:  6, ar: 'لا يحب الله',    en: 'La Yuhibbullah',      driveId: '1wWVKzWFu3VGgdJspaXJI0SbixbjgWJja', sizeMb: 4.5 },
  { num:  7, ar: 'وإذا سمعوا',     en: 'Wa Iza Samiu',        driveId: '12re9G4vHga-ctqkH9-Nl62uVm9xUx3_I', sizeMb: 4.6 },
  { num:  8, ar: 'ولو أننا',       en: 'Wa Lau Annana',       driveId: '13iAPtHfuo3CAiIHW3FaIpZiz-k3p_vmN', sizeMb: 4.6 },
  { num:  9, ar: 'قال الملأ',      en: 'Qalal Malao',         driveId: '1S2e4d_Qx_LJFEz2U2_84IGfXLprf6ZOA', sizeMb: 4.5 },
  { num: 10, ar: 'واعلموا',        en: 'Wa Alamu',            driveId: '1-en_42K6RciSXv5AQYCjtUMHOKr9Ap1q', sizeMb: 4.5 },
  { num: 11, ar: 'يعتذرون',        en: 'Yaatazeroon',         driveId: '1iQdb1s7vWprW1eJ7r9ugEnuXzTCbXDPf', sizeMb: 4.6 },
  { num: 12, ar: 'وما من دابة',    en: 'Wa Ma Min Dabbah',    driveId: '1BZ7j1ip93cKpTb24l2Xz3XFjGNNrOHJJ', sizeMb: 4.5 },
  { num: 13, ar: 'وما أبرئ',      en: 'Wa Ma Ubarrio',       driveId: '1fIHQCGXHAMXzVbwVJ6zkpRPEPs4WH7-b', sizeMb: 4.5 },
  { num: 14, ar: 'ربما',           en: 'Rubama',              driveId: '1x8F26f8wOSuxGXrafAFxMALzen2vxLxP', sizeMb: 4.4 },
  { num: 15, ar: 'سبحان الذي',    en: 'Subhanalladhi',       driveId: '1nPMWQ6vhhCE64QwnOTIscjmTMtR4HU5b', sizeMb: 4.5 },
  { num: 16, ar: 'قال ألم',        en: 'Qal Alam',            driveId: '1RLA6awKN9kXvkB2B69Iyc7Emg3O6YtJZ', sizeMb: 4.5 },
  { num: 17, ar: 'اقترب',          en: 'Iqtaraba',            driveId: '1sjMIvmbfrcf72BMdKRDj5QdUELbKW2ej', sizeMb: 4.3 },
  { num: 18, ar: 'قد أفلح',        en: 'Qad Aflaha',          driveId: '1gR3lcqW01jxYA9Yb6QrbVG5nZE_E8Mki', sizeMb: 4.5 },
  { num: 19, ar: 'وقال الذين',     en: 'Wa Qalallazina',      driveId: '1Bqth0qd2zVMK9jE4SLi3Qd3GqalYdNo_', sizeMb: 4.6 },
  { num: 20, ar: 'أمن خلق',        en: 'Amman Khalaq',        driveId: '1SZC25odIkMNmuhGJn-ys1PHIg2K7cO-Y', sizeMb: 4.4 },
  { num: 21, ar: 'اتل ما أوحي',   en: 'Utlu Ma Oohi',        driveId: '1bMdGtWknND0GOQlgB5y6I2y2QwO21UWo', sizeMb: 4.6 },
  { num: 22, ar: 'ومن يقنت',       en: 'Wa Man Yaqnut',       driveId: '1hA9Vq8m_Vx3t_kqYtw8_oARpbiVCe12J', sizeMb: 6.5 },
  { num: 23, ar: 'وما لي',         en: 'Wa Mali',             driveId: '1BmqxkOaxr-idO8ro9Er7gcDZS2FY4Ebz', sizeMb: 4.6 },
  { num: 24, ar: 'فمن أظلم',       en: 'Faman Azlam',         driveId: '12yHvgKIPj_KOZadGo5mfpzkl-VWKNnBx', sizeMb: 4.4 },
  { num: 25, ar: 'إليه يرد',       en: 'Ilaihi Yuraddu',      driveId: '1qjVE6dAlhaSQ9tkyTKe26FcRHRL3hY6d', sizeMb: 4.5 },
  { num: 26, ar: 'حم',             en: 'Ha Mim',              driveId: '1WonVLHAaH_D40FryuKvaN8qcgvjP4Cax', sizeMb: 4.4 },
  { num: 27, ar: 'قال فما خطبكم', en: 'Qala Fama Khatbukum', driveId: '1PZvpv22RLOV-_UTNxi0jZjKxehTxo033', sizeMb: 4.4 },
  { num: 28, ar: 'قد سمع الله',    en: 'Qad Sami Allah',      driveId: '1DJw9FKGtvuamSSWdQYjgG0EoAfjnwlmM', sizeMb: 4.8 },
  { num: 29, ar: 'تبارك الذي',     en: 'Tabarakalladhi',      driveId: '1C4CPl13cJaldcJqUtcDIDyYiNH0GUO4N', sizeMb: 4.8 },
  { num: 30, ar: 'عم',             en: 'Amma',                driveId: '1S3NCv1OTmhKuddP36yoH31iOtMQVwUi3', sizeMb: 9.0 },
];

const TOTAL_MB = PARAH_DATA.reduce((s, p) => s + p.sizeMb, 0);

function driveUrl(id: string) {
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

// ── IndexedDB helpers ────────────────────────────────────────────────────────
const DB_NAME  = 'qa-parah';
const DB_STORE = 'pdfs';

function openDB(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror   = () => rej(r.error);
  });
}
async function dbPut(key: string, val: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(val, key);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror    = () => { db.close(); rej(tx.error); };
  });
}
async function dbGet(key: string): Promise<Blob | undefined> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const rq = tx.objectStore(DB_STORE).get(key);
    rq.onsuccess = () => { db.close(); res(rq.result); };
    rq.onerror   = () => { db.close(); rej(rq.error); };
  });
}
async function dbDelete(key: string): Promise<void> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(key);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror    = () => { db.close(); rej(tx.error); };
  });
}

const pKey  = (num: number) => `parah_${String(num).padStart(2, '0')}`;
const lsKey = (num: number) => `parah360:${num}:done`;

async function fetchBlob(url: string): Promise<Blob> {
  if (Capacitor.isNativePlatform()) {
    const res: any = await CapacitorHttp.get({ url, responseType: 'blob' });
    const b64: string = typeof res.data === 'string' ? res.data : '';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'application/pdf' });
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.blob();
}

// ── PDF Viewer ───────────────────────────────────────────────────────────────
// Android WebView cannot render PDFs in iframes; we use PDF.js to render
// each page to a canvas and display as JPEG images — works fully offline.
const PdfViewer: React.FC<{ parah: ParahInfo; onClose: () => void }> = ({ parah, onClose }) => {
  useBarIcons(true); // dark PDF viewer
  const ar = uiLang() === 'ar';
  const N = numHelper(ar ? 'ar' : 'en');
  const [pages, setPages]         = useState<string[]>([]);
  const [totalPages, setTotal]    = useState(0);
  const [status, setStatus]       = useState<'loading' | 'rendering' | 'done' | 'error'>('loading');
  const [errMsg, setErrMsg]       = useState('');
  const cancelledRef              = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;
    setPages([]);
    setTotal(0);
    setStatus('loading');

    (async () => {
      try {
        const blob = await dbGet(pKey(parah.num));
        if (!blob) throw new Error('not-found');
        if (cancelledRef.current) return;

        const arrayBuffer = await blob.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
        if (cancelledRef.current) return;

        setTotal(pdf.numPages);
        setStatus('rendering');

        const W = window.innerWidth * (window.devicePixelRatio || 1);

        for (let i = 1; i <= pdf.numPages; i++) {
          if (cancelledRef.current) break;
          const page    = await pdf.getPage(i);
          const vp0     = page.getViewport({ scale: 1 });
          const scale   = W / vp0.width;
          const vp      = page.getViewport({ scale });
          const canvas  = document.createElement('canvas');
          canvas.width  = vp.width;
          canvas.height = vp.height;
          const ctx = canvas.getContext('2d')!;
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          if (!cancelledRef.current) {
            setPages(prev => [...prev, canvas.toDataURL('image/jpeg', 0.92)]);
          }
        }
        if (!cancelledRef.current) setStatus('done');
      } catch (e: any) {
        if (!cancelledRef.current) {
          setErrMsg(e.message === 'not-found'
            ? (ar ? 'الملف غير موجود — أعد تنزيله.' : 'PDF not found — please re-download.')
            : (ar ? 'تعذّر عرض الملف.' : 'Failed to render PDF.'));
          setStatus('error');
        }
      }
    })();

    return () => { cancelledRef.current = true; };
  }, [parah.num]);

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: '#111', display: 'flex', flexDirection: 'column', padding: safePad(0) }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
        background: 'rgba(0,0,0,.85)', borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
        <button onClick={onClose}
          style={{ background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
            borderRadius: 10, width: 36, height: 36, display: 'flex', alignItems: 'center',
            justifyContent: 'center', cursor: 'pointer' }}>
          <Icon name="arrow-left" sz={18} col="#fff" />
        </button>
        <div style={{ flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 800, fontSize: 15 }}>
            Parah {parah.num} — {parah.en}
          </div>
          <div style={{ color: GOLD, fontFamily: 'serif', fontSize: 14, direction: 'rtl', textAlign: 'left' }}>
            {parah.ar}
          </div>
        </div>
        {status === 'rendering' && (
          <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 12, textAlign: 'right' }}>
            {pages.length}/{totalPages}
          </div>
        )}
      </div>

      {/* Page list */}
      <div style={{ flex: 1, overflowY: 'auto', background: '#f5f0e8' }}>

        {status === 'loading' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center',
            justifyContent: 'center', height: '100%', gap: 14 }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%',
              border: `3px solid ${GREEN}`, borderTopColor: 'transparent',
              animation: 'pSpin .7s linear infinite' }} />
            <span style={{ color: '#888', fontSize: 13 }}>{ar ? 'جارٍ فتح الجزء…' : 'Opening Parah…'}</span>
          </div>
        )}

        {status === 'error' && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '100%', color: '#e87', fontSize: 13, padding: 24, textAlign: 'center' }}>
            {errMsg}
          </div>
        )}

        {pages.map((dataUrl, i) => (
          <img key={i} src={dataUrl} alt={ar ? `صفحة ${N(i + 1)}` : `Page ${i + 1}`}
            style={{ width: '100%', display: 'block' }} />
        ))}

        {status === 'rendering' && pages.length < totalPages && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 20, gap: 10 }}>
            <div style={{ width: 18, height: 18, borderRadius: '50%',
              border: `2px solid ${GREEN}`, borderTopColor: 'transparent',
              animation: 'pSpin .7s linear infinite' }} />
            <span style={{ color: '#888', fontSize: 12 }}>
              {ar ? `جارٍ عرض الصفحة ${N(pages.length + 1)} من ${N(totalPages)}…` : `Rendering page ${pages.length + 1} of ${totalPages}…`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Main Parah Library ───────────────────────────────────────────────────────
export const ParahLibrary: React.FC<{ lang: 'en' | 'ar'; onBack: () => void }> = ({ lang, onBack }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;

  const [installed, setInstalled] = useState<Record<number, boolean>>(() => {
    const map: Record<number, boolean> = {};
    PARAH_DATA.forEach((p) => { map[p.num] = localStorage.getItem(lsKey(p.num)) === '1'; });
    return map;
  });

  const [downloading, setDownloading] = useState(false);
  const [currentNum, setCurrentNum]   = useState<number | null>(null);
  const [dlError, setDlError]         = useState<string | null>(null);
  const cancelRef                     = useRef(false);
  const [viewing, setViewing]         = useState<ParahInfo | null>(null);

  const installedCount = Object.values(installed).filter(Boolean).length;
  const allDone        = installedCount === 30;

  const markInstalled = (num: number) => {
    setInstalled((prev) => ({ ...prev, [num]: true }));
    localStorage.setItem(lsKey(num), '1');
  };

  const downloadAll = async () => {
    setDownloading(true);
    setDlError(null);
    cancelRef.current = false;

    for (const p of PARAH_DATA) {
      if (cancelRef.current) break;
      if (installed[p.num]) continue;   // already have it — skip
      setCurrentNum(p.num);
      try {
        const blob = await fetchBlob(driveUrl(p.driveId));
        if (cancelRef.current) break;
        await dbPut(pKey(p.num), blob);
        markInstalled(p.num);
      } catch {
        setDlError(
          A(`فشل تنزيل الجزء ${p.num}. تأكد من الاتصال ثم حاول مجدداً.`,
            `Parah ${p.num} download failed. Check your connection and retry.`),
        );
        break;
      }
    }

    setDownloading(false);
    setCurrentNum(null);
  };

  const pause = () => { cancelRef.current = true; };

  const removeOne = async (p: ParahInfo) => {
    await dbDelete(pKey(p.num));
    setInstalled((prev) => ({ ...prev, [p.num]: false }));
    localStorage.removeItem(lsKey(p.num));
  };

  if (viewing) return <PdfViewer parah={viewing} onClose={() => setViewing(null)} />;

  const pct = Math.round((installedCount / 30) * 100);
  const remaining = PARAH_DATA.filter((p) => !installed[p.num]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>

      {/* ── Header ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
        borderBottom: '1px solid rgba(255,255,255,.08)', flexShrink: 0 }}>
        <button onClick={onBack}
          style={{ background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)',
            borderRadius: 12, width: 36, height: 36, display: 'flex', alignItems: 'center',
            justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
          <Icon name="arrow-left" sz={18} col="rgba(255,255,255,0.85)" />
        </button>
        <div style={{ flex: 1 }}>
          <div style={{ color: '#fff', fontWeight: 900, fontSize: 16 }}>
            {A('القرآن الكريم — ١٦ سطراً', 'Colour-Coded Quran — 16 Lines')}
          </div>
          <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 12 }}>
            {A('هندي / باكستاني', 'Indo-Pak edition')} · {installedCount}/30 {A('محفوظة', 'saved')}
          </div>
        </div>
      </div>

      {/* ── Download card ── */}
      {!allDone && (
        <div style={{ margin: '12px 14px 0', background: 'rgba(255,255,255,.04)',
          border: '1px solid rgba(255,255,255,.08)', borderRadius: 18, padding: '16px', flexShrink: 0 }}>

          {/* Overall progress bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <span style={{ color: '#fff', fontWeight: 800, fontSize: 14 }}>
              {downloading
                ? A(`جارٍ تنزيل الجزء ${currentNum} من 30…`, `Downloading Juz ${currentNum} of 30…`)
                : installedCount > 0
                  ? A(`تم تنزيل ${installedCount} جزءاً — ${remaining.length} متبقية`, `${installedCount} downloaded — ${remaining.length} remaining`)
                  : A('تنزيل القرآن كاملاً', 'Download the complete Quran')}
            </span>
            <span style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, fontWeight: 700 }}>{pct}%</span>
          </div>

          <div style={{ height: 8, borderRadius: 5, background: 'rgba(255,255,255,.07)', overflow: 'hidden', marginBottom: 12 }}>
            <div style={{
              height: '100%',
              background: `linear-gradient(90deg, ${GREEN}, ${GOLD})`,
              width: `${pct}%`,
              transition: 'width .4s',
              borderRadius: 5,
            }} />
          </div>

          {/* Size hint */}
          <div style={{ color: 'rgba(255,255,255,.35)', fontSize: 12, marginBottom: 12 }}>
            {A(`الحجم الكلي ≈ ${TOTAL_MB.toFixed(0)} ميغابايت · يعمل بدون إنترنت بعد التنزيل`,
               `Total ≈ ${TOTAL_MB.toFixed(0)} MB · works fully offline after download`)}
          </div>

          {dlError && (
            <div style={{ background: 'rgba(239,68,68,.08)', border: '1px solid rgba(239,68,68,.2)',
              borderRadius: 10, padding: '8px 12px', color: '#f87171', fontSize: 12, marginBottom: 12 }}>
              {dlError}
            </div>
          )}

          {/* Single action button */}
          {downloading ? (
            <button onClick={pause}
              style={{ width: '100%', padding: '14px', borderRadius: 14, border: '1px solid rgba(255,255,255,.12)',
                background: 'rgba(255,255,255,.06)', color: '#fff', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>
              {A('⏸ إيقاف مؤقت', '⏸ Pause')}
            </button>
          ) : (
            <button onClick={downloadAll}
              style={{ width: '100%', padding: '14px', borderRadius: 14, border: 'none',
                background: `linear-gradient(135deg, ${GREEN}, #047A40)`,
                color: '#fff', fontSize: 15, fontWeight: 900, cursor: 'pointer',
                boxShadow: `0 4px 20px ${GREEN}55` }}>
              {installedCount > 0
                ? A(`⬇ متابعة التنزيل (${remaining.length} جزء متبقي)`, `⬇ Resume Download (${remaining.length} left)`)
                : A('⬇ تنزيل جميع الأجزاء الثلاثين', '⬇ Download All 30 Parahs')}
            </button>
          )}
        </div>
      )}

      {allDone && (
        <div style={{ margin: '12px 14px 0', background: `${GREEN}14`,
          border: `1px solid ${GREEN}40`, borderRadius: 14, padding: '12px 16px',
          display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          <span style={{ fontSize: 22 }}>✅</span>
          <div>
            <div style={{ color: GREEN, fontWeight: 800, fontSize: 14 }}>
              {A('تم تنزيل القرآن كاملاً', 'All 30 Parahs Downloaded')}
            </div>
            <div style={{ color: 'rgba(255,255,255,.45)', fontSize: 12 }}>
              {A('اضغط على أي جزء للقراءة', 'Tap any Juz to read')}
            </div>
          </div>
        </div>
      )}

      {/* ── Parah table ── */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '10px 14px 24px', marginTop: 10 }}>
        {PARAH_DATA.map((p) => {
          const done     = installed[p.num];
          const active   = currentNum === p.num && downloading;

          return (
            <div key={p.num}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0',
                borderBottom: '1px solid rgba(255,255,255,.05)' }}>

              {/* Number badge */}
              <div style={{
                width: 40, height: 40, borderRadius: 11, flexShrink: 0,
                background: active ? `${GREEN}30` : done ? `${GREEN}18` : 'rgba(255,255,255,.04)',
                border: `1.5px solid ${active ? GREEN : done ? GREEN + '50' : 'rgba(255,255,255,.08)'}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: done || active ? GREEN : 'rgba(255,255,255,.4)',
                fontWeight: 900, fontSize: 14,
              }}>
                {active
                  ? <div style={{ width: 16, height: 16, borderRadius: '50%',
                      border: `2px solid ${GREEN}`, borderTopColor: 'transparent',
                      animation: 'pSpin .7s linear infinite' }} />
                  : done ? '✓' : p.num}
              </div>

              {/* Names */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: done ? '#fff' : 'rgba(255,255,255,.75)',
                  fontFamily: 'serif', fontSize: 17, direction: 'rtl', textAlign: 'left', lineHeight: 1.2 }}>
                  {p.ar}
                </div>
                <div style={{ color: 'rgba(255,255,255,.38)', fontSize: 12, marginTop: 2 }}>
                  Juz {p.num} · {p.en} · {p.sizeMb} MB
                </div>
              </div>

              {/* Read / delete — only shown once downloaded */}
              {done && (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button onClick={() => setViewing(p)}
                    style={{ background: GREEN, color: '#fff', border: 'none', borderRadius: 10,
                      padding: '7px 14px', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
                    {A('قراءة', 'Read')}
                  </button>
                  <button onClick={() => removeOne(p)}
                    style={{ background: 'rgba(239,68,68,.1)', color: '#f87171',
                      border: '1px solid rgba(239,68,68,.2)', borderRadius: 10,
                      padding: '7px 9px', fontSize: 13, cursor: 'pointer' }}>
                    🗑
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <style>{`@keyframes pSpin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );
};
