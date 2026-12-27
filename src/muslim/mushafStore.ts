// Shared storage + edition registry for the downloadable Mushaf PDFs (used by
// the MushafFlip reader and the Quran menu's delete buttons), so the Drive IDs
// and IndexedDB keys stay in one place.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

export type MushafEditionId = 'madani' | 'lines15' | 'lines16' | 'lines18' | 'lines21' | 'color16' | 'engtrans' | 'bigtext';

export interface MushafEdition {
  id: MushafEditionId;
  titleEn: string; titleAr: string;
  subEn: string;   subAr: string;
  downloadUrls: string[]; // tried in order: mirror first (if set), then Drive
  idbKey: string;      // IndexedDB key for the cached PDF blob
  lastPageKey: string; // localStorage key for the last-read page
}

// drive.usercontent serves the real bytes for large files (the old
// uc?export=download shows a "can't scan for viruses" HTML page first). Old-style
// Drive file IDs (starting with 0B) also need their resourcekey to be allowed.
function driveUrl(fileId: string, resourceKey?: string): string {
  const rk = resourceKey ? `&resourcekey=${resourceKey}` : '';
  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t${rk}`;
}

// Optional mirror for the PDFs, tried before Google Drive (Drive throttles busy
// files and can block them with a quota page). Upload each edition's PDF under
// the file name given below, e.g. as assets of a GitHub release, then set this to
// the folder address, e.g. https://github.com/OWNER/REPO/releases/download/mushaf-v1
// Left empty, the app downloads from Drive only, as before.
export const MUSHAF_MIRROR_BASE: string = '';

function sources(fileName: string, driveId: string): string[] {
  const mirror = MUSHAF_MIRROR_BASE ? [`${MUSHAF_MIRROR_BASE.replace(/\/+$/, '')}/${fileName}`] : [];
  return [...mirror, driveUrl(driveId)];
}

const FILE_MADANI = '1v9C1ixKOFRt_3jxWBGKA660kgqEtNw_W';
// 15/16/18/21-line: Muslim360 in-house full-screen editions (tall phone-aspect
// page, white background, ruled lines). Fresh Drive files, so the new IDs also
// cache-bust old downloads; the TOC maps in mushafIndex.ts match these PDFs.
const FILE_15 = '1BzDmbppYfDO_RuQ_cJW2pQxYhA6T1vpk';
const FILE_16 = '1wkO2UP_ekovK_7XDI8PVtYfoYSA7Vx5L';
const FILE_18 = '1m4hT7zUOZSzB0fM3rJbpqlB2PQsdX_in';
const FILE_21 = '1dHukZH-0AmrPEaCEyrlsspRx9KsSYxqR';
const FILE_COLOR16 = '1VhKczIGNcgfVAfBosBfVUBOGwbZ-Sd7F';
const FILE_ENGTRANS = '1SFab3Un7E8mZEXwPOxhU87qcAOVtry0f';
const FILE_BIGTEXT = '1PWPuqGW3QLm8feDw-CiibwCdi7wMq7qq';

export const MUSHAF_EDITIONS: Record<MushafEditionId, MushafEdition> = {
  madani: {
    id: 'madani',
    titleEn: 'AlQuran-Madani', titleAr: 'القرآن المدني',
    subEn: 'Read the full Mushaf · flip pages', subAr: 'اقرأ المصحف كاملاً بتقليب الصفحات',
    downloadUrls: sources('quran-madani.pdf', FILE_MADANI),
    idbKey: `mushaf_flip_${FILE_MADANI}`,
    lastPageKey: `mushaf_flip_last_${FILE_MADANI}`,
  },
  // Keep the 15-line keys exactly as before so existing downloads / last page survive.
  lines15: {
    id: 'lines15',
    titleEn: '15 Lines Quran', titleAr: 'القرآن ١٥ سطراً',
    subEn: 'Read the full Mushaf · flip pages', subAr: 'اقرأ المصحف كاملاً بتقليب الصفحات',
    downloadUrls: sources('quran-15-lines.pdf', FILE_15),
    idbKey: `mushaf_flip_${FILE_15}`,
    lastPageKey: `mushaf_flip_last_${FILE_15}`,
  },
  lines16: {
    id: 'lines16',
    titleEn: '16 Line Quran', titleAr: 'القرآن ١٦ سطراً',
    subEn: 'Read the full Mushaf · flip pages', subAr: 'اقرأ المصحف كاملاً بتقليب الصفحات',
    downloadUrls: sources('quran-16-lines.pdf', FILE_16),
    idbKey: `mushaf_flip_${FILE_16}`,
    lastPageKey: `mushaf_flip_last_${FILE_16}`,
  },
  lines18: {
    id: 'lines18',
    titleEn: '18 Line Quran', titleAr: 'القرآن ١٨ سطراً',
    subEn: 'Read the full Mushaf · flip pages', subAr: 'اقرأ المصحف كاملاً بتقليب الصفحات',
    downloadUrls: sources('quran-18-lines.pdf', FILE_18),
    idbKey: `mushaf_flip_${FILE_18}`,
    lastPageKey: `mushaf_flip_last_${FILE_18}`,
  },
  lines21: {
    id: 'lines21',
    titleEn: '21 Lines Quran', titleAr: 'القرآن ٢١ سطراً',
    subEn: 'Read the full Mushaf · flip pages', subAr: 'اقرأ المصحف كاملاً بتقليب الصفحات',
    downloadUrls: sources('quran-21-lines.pdf', FILE_21),
    idbKey: `mushaf_flip_${FILE_21}`,
    lastPageKey: `mushaf_flip_last_${FILE_21}`,
  },
  color16: {
    id: 'color16',
    titleEn: 'Color Quran 16 Lines Tajwidi', titleAr: 'القرآن الملوّن ١٦ سطراً بالتجويد',
    subEn: 'Colour-coded tajwid · flip pages', subAr: 'تجويد ملوّن · تقليب الصفحات',
    downloadUrls: sources('quran-color-16-lines-tajweed.pdf', FILE_COLOR16),
    idbKey: `mushaf_flip_${FILE_COLOR16}`,
    lastPageKey: `mushaf_flip_last_${FILE_COLOR16}`,
  },
  engtrans: {
    id: 'engtrans',
    titleEn: 'Quran with English Translation', titleAr: 'القرآن مع الترجمة الإنجليزية',
    subEn: 'Arabic + English · flip pages', subAr: 'عربي + إنجليزي · تقليب الصفحات',
    downloadUrls: sources('quran-english-translation.pdf', FILE_ENGTRANS),
    idbKey: `mushaf_flip_${FILE_ENGTRANS}`,
    lastPageKey: `mushaf_flip_last_${FILE_ENGTRANS}`,
  },
  bigtext: {
    id: 'bigtext',
    titleEn: 'Quran — Bigger Text (Elders)', titleAr: 'القرآن بخط كبير لكبار السن',
    subEn: 'Large print · flip pages', subAr: 'خط كبير · تقليب الصفحات',
    downloadUrls: sources('quran-big-text.pdf', FILE_BIGTEXT),
    idbKey: `mushaf_flip_${FILE_BIGTEXT}`,
    lastPageKey: `mushaf_flip_last_${FILE_BIGTEXT}`,
  },
};

const DB_NAME = 'qa-mushaf-flip';
const DB_STORE = 'pdf';

function openDB(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(DB_STORE);
    r.onsuccess = () => res(r.result);
    r.onerror   = () => rej(r.error);
  });
}

export async function mushafGet(idbKey: string): Promise<Blob | undefined> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const rq = tx.objectStore(DB_STORE).get(idbKey);
    rq.onsuccess = () => { db.close(); res(rq.result); };
    rq.onerror   = () => { db.close(); rej(rq.error); };
  });
}

export async function mushafPut(val: Blob, idbKey: string): Promise<void> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(val, idbKey);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror    = () => { db.close(); rej(tx.error); };
  });
}

export async function mushafDelete(idbKey: string): Promise<void> {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(idbKey);
    tx.oncomplete = () => { db.close(); res(); };
    tx.onerror    = () => { db.close(); rej(tx.error); };
  });
}

/** True if this edition's PDF is already downloaded on this device. */
export async function mushafIsDownloaded(idbKey: string): Promise<boolean> {
  try {
    const db = await openDB();
    return await new Promise<boolean>((res) => {
      const tx = db.transaction(DB_STORE, 'readonly');
      const rq = tx.objectStore(DB_STORE).count(idbKey);
      rq.onsuccess = () => { db.close(); res(rq.result > 0); };
      rq.onerror   = () => { db.close(); res(false); };
    });
  } catch { return false; }
}

/** Remove this edition's downloaded PDF and forget its last-read page. */
export async function mushafRemoveAll(edition: MushafEdition): Promise<void> {
  try { await mushafDelete(edition.idbKey); } catch { /* already gone */ }
  try { localStorage.removeItem(edition.lastPageKey); } catch { /* ignore */ }
}

// ── Download (reports progress as bytesDone / bytesTotal) ─────────────────────
export type OnProgress = (done: number, total: number) => void;
const CHUNK = 2 * 1024 * 1024;

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
const isPdfBytes = (b: Uint8Array) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46; // %PDF
const headerVal = (h: Record<string, string> | undefined, name: string) => {
  if (!h) return '';
  const k = Object.keys(h).find(x => x.toLowerCase() === name);
  return k ? h[k] : '';
};
async function looksLikePdf(blob: Blob): Promise<boolean> {
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  return isPdfBytes(head);
}

// A *complete* PDF starts with %PDF and ends with the %%EOF trailer. A download
// cut short on a flaky connection still starts with %PDF (so the header check
// passes) but is missing %%EOF — opening it then fails in every renderer and
// gets cached forever. Reject such a truncated file so it is re-fetched instead.
async function looksCompletePdf(blob: Blob): Promise<boolean> {
  if (blob.size < 1024) return false;
  const head = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (!isPdfBytes(head)) return false;
  const tail = new Uint8Array(await blob.slice(Math.max(0, blob.size - 2048)).arrayBuffer());
  // search the tail for "%%EOF" (0x25 0x25 0x45 0x4F 0x46)
  for (let i = tail.length - 5; i >= 0; i--) {
    if (tail[i] === 0x25 && tail[i+1] === 0x25 && tail[i+2] === 0x45 && tail[i+3] === 0x4F && tail[i+4] === 0x46) return true;
  }
  return false;
}

async function fetchPdf(url: string, onProgress: OnProgress, stopped: () => boolean): Promise<Blob> {
  if (Capacitor.isNativePlatform()) {
    // Native HTTP (bypasses CORS) returns the whole response at once, so fetch in
    // 2 MB Range pieces for real progress. A server that ignores Range answers 200
    // with the full file — used as-is.
    const parts: BlobPart[] = [];
    let start = 0;
    for (;;) {
      if (stopped()) throw new Error('cancelled');
      const res: any = await CapacitorHttp.get({
        url, responseType: 'blob', headers: { Range: `bytes=${start}-${start + CHUNK - 1}` },
      });
      if (res.status >= 400) throw new Error('HTTP ' + res.status);
      const bytes = b64ToBytes(typeof res.data === 'string' ? res.data : '');
      if (start === 0 && !isPdfBytes(bytes)) throw new Error('not-pdf');
      const range = headerVal(res.headers, 'content-range'); // "bytes 0-2097151/48213456"
      if (res.status !== 206 || !range) {
        onProgress(bytes.length, bytes.length);
        return new Blob([bytes], { type: 'application/pdf' });
      }
      parts.push(bytes);
      start += bytes.length;
      const total = parseInt(range.split('/')[1], 10) || 0;
      onProgress(start, total);
      if (bytes.length === 0 || (total && start >= total)) break;
    }
    return new Blob(parts, { type: 'application/pdf' });
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const total = Number(r.headers.get('content-length')) || 0;
  if (!r.body) { const b = await r.blob(); onProgress(b.size, b.size); return b; }
  const reader = r.body.getReader();
  const parts: BlobPart[] = [];
  let done = 0;
  for (;;) {
    if (stopped()) { reader.cancel().catch(() => {}); throw new Error('cancelled'); }
    const { done: end, value } = await reader.read();
    if (end) break;
    parts.push(value);
    done += value.length;
    onProgress(done, total);
  }
  return new Blob(parts, { type: 'application/pdf' });
}

/** Download an edition's PDF with progress and cache it. Tries each source in
 *  turn (mirror, then Drive). Throws the last source's error: 'not-pdf' when the
 *  file isn't shared publicly, 'incomplete' for a cut-off download, 'cancelled'
 *  when stopped() turns true. */
export async function downloadMushaf(edition: MushafEdition, onProgress: OnProgress, stopped: () => boolean = () => false): Promise<void> {
  let lastErr: unknown = new Error('no-source');
  for (const url of edition.downloadUrls) {
    try {
      const blob = await fetchPdf(url, onProgress, stopped);
      if (!(await looksLikePdf(blob))) throw new Error('not-pdf');
      // Only cache a fully-downloaded PDF — a truncated one would open-fail forever.
      if (!(await looksCompletePdf(blob))) throw new Error('incomplete');
      await mushafPut(blob, edition.idbKey);
      return;
    } catch (e) {
      if (stopped() || (e as Error)?.message === 'cancelled') throw e;
      lastErr = e;
      onProgress(0, 0);
    }
  }
  throw lastErr;
}
