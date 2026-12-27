// Bundled, offline Quran data (Arabic Uthmani + English translation).
// Source: risan/quran-json. The English is the Saheeh International translation,
// which is copyrighted, not public domain: see docs/CREDITS.md before release.
// Full verse text is lazy-loaded so it never bloats the initial app bundle.
import metaRaw from './meta.json';

export interface SurahMeta {
  id: number;
  name: string;            // Arabic name
  transliteration: string; // e.g. "Al-Fatihah"
  translation: string;     // English meaning, e.g. "The Opener"
  type: string;            // "meccan" | "medinan"
  total_verses: number;
}

export interface Verse { n: number; a: string; t: string } // number, arabic, translation
export interface SurahText { id: number; verses: Verse[] }

export const SURAHS: SurahMeta[] = metaRaw as SurahMeta[];

let cache: SurahText[] | null = null;

/** Lazy-load the full Quran text (≈2.3 MB) as a code-split chunk on first use. */
export async function loadQuran(): Promise<SurahText[]> {
  if (!cache) {
    const mod = await import('./quran.json');
    cache = ((mod as any).default ?? mod) as SurahText[];
  }
  return cache;
}

export async function loadSurah(id: number): Promise<SurahText | undefined> {
  const all = await loadQuran();
  return all.find((s) => s.id === id);
}
