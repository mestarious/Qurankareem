// Shared Quran plumbing: reciters, direct audio URLs, tafsir editions/fetching and
// saved choices. Used by the surah list (OnlineQuran) and the reader (QuranReader).

// Reciters play from direct, predictable MP3 URLs — no JSON API call, so the
// reciter list and Warsh/Hafs styles appear instantly.
//   Hafs  → everyayah.com, per-ayah files (enables ayah-by-ayah playback)
//   Warsh → mp3quran.net, full-surah files (per-ayah Warsh audio does not exist)
export interface Reciter {
  id: string;
  name: string;
  style: 'Hafs' | 'Warsh';
  mode: 'ayah' | 'surah';
  base: string; // ayah: everyayah folder name; surah: full mp3quran base URL (trailing /)
  img?: string; // optional reciter photo URL; falls back to an initials avatar when absent
}

export const RECITERS: Reciter[] = [
  // Hafs ʿan ʿAsim — per-ayah (everyayah.com)
  { id: 'Alafasy_128kbps',                name: 'Mishary Alafasy',       style: 'Hafs',  mode: 'ayah',  base: 'Alafasy_128kbps' },
  { id: 'Husary_128kbps',                 name: 'Mahmoud Al-Husary',     style: 'Hafs',  mode: 'ayah',  base: 'Husary_128kbps' },
  { id: 'Minshawy_Murattal_128kbps',      name: 'Al-Minshawi',           style: 'Hafs',  mode: 'ayah',  base: 'Minshawy_Murattal_128kbps' },
  { id: 'Abdul_Basit_Murattal_192kbps',   name: 'Abdul Basit',           style: 'Hafs',  mode: 'ayah',  base: 'Abdul_Basit_Murattal_192kbps' },
  { id: 'Abdurrahmaan_As-Sudais_192kbps', name: 'Abdurrahman As-Sudais', style: 'Hafs',  mode: 'ayah',  base: 'Abdurrahmaan_As-Sudais_192kbps' },
  { id: 'Ghamadi_40kbps',                 name: 'Saad Al-Ghamdi',        style: 'Hafs',  mode: 'ayah',  base: 'Ghamadi_40kbps' },
  // Warsh ʿan Nafiʿ — per-ayah (everyayah.com; note the "warsh/" subfolder)
  { id: 'warsh_ibrahim_aldosary_128kbps', name: 'Ibrahim Al-Dosari', style: 'Warsh', mode: 'ayah', base: 'warsh/warsh_ibrahim_aldosary_128kbps' },
  { id: 'warsh_yassin_al_jazaery_64kbps', name: 'Yassin Al-Jazairi', style: 'Warsh', mode: 'ayah', base: 'warsh/warsh_yassin_al_jazaery_64kbps' },
  // Warsh ʿan Nafiʿ — full-surah (mp3quran.net), all 114 surahs
  { id: 'warsh_benkirane', name: 'Abdelmoujib Benkirane', style: 'Warsh', mode: 'surah', base: 'https://server16.mp3quran.net/A-Benkirane/Rewayat-Warsh-A-n-Nafi/' },
  { id: 'warsh_belalya',   name: 'Rachid Belalya',        style: 'Warsh', mode: 'surah', base: 'https://server6.mp3quran.net/bl3/Rewayat-Warsh-A-n-Nafi/' },
  { id: 'warsh_qazabri',   name: 'Omar Al-Qazabri',       style: 'Warsh', mode: 'surah', base: 'https://server9.mp3quran.net/omar_warsh/' },
  { id: 'warsh_sayed',     name: 'Mohammad Saayed',       style: 'Warsh', mode: 'surah', base: 'https://server16.mp3quran.net/m_sayed/Rewayat-Warsh-A-n-Nafi/' },
];

// Verse count of each of the 114 surahs (index 0 = Al-Fatihah). Used to download
// the whole Quran surah-by-surah without needing the online chapter list.
export const AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128, 111, 110, 98, 135,
  112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30, 73, 54, 45, 83, 182, 88, 75, 85,
  54, 53, 89, 59, 37, 35, 38, 29, 18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13,
  14, 11, 11, 18, 12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19, 5, 8, 8, 11,
  11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

export const pad3 = (n: number) => String(n).padStart(3, '0');
export const ayahUrl  = (folder: string, surah: number, ayah: number) =>
  `https://everyayah.com/data/${folder}/${pad3(surah)}${pad3(ayah)}.mp3`;
export const surahUrl = (base: string, surah: number) => `${base}${pad3(surah)}.mp3`;

// Tafsir loads per-ayah as small JSON files from jsDelivr (spa5k/tafsir_api),
// which is reachable in many places api.quran.com is not. Editions span many
// languages; `rtl` marks right-to-left scripts for correct text direction.
export interface Tafsir { slug: string; name: string; lang: string; rtl?: boolean }

export const TAFSIRS: Tafsir[] = [
  // English
  { slug: 'en-tafisr-ibn-kathir',            name: 'Ibn Kathir',           lang: 'English' },
  { slug: 'en-tafsir-maarif-ul-quran',       name: 'Maarif-ul-Quran',      lang: 'English' },
  { slug: 'en-tafsir-al-mukhtasar',          name: 'Al-Mukhtasar',         lang: 'English' },
  { slug: 'en-tazkirul-quran',               name: 'Tazkirul Quran',       lang: 'English' },
  { slug: 'en-al-jalalayn',                  name: 'Al-Jalalayn',          lang: 'English' },
  { slug: 'en-tafsir-ibn-abbas',             name: 'Ibn Abbas',            lang: 'English' },
  { slug: 'en-asbab-al-nuzul-by-al-wahidi',  name: 'Asbab al-Nuzul (Wahidi)', lang: 'English' },
  { slug: 'en-tafsir-al-tustari',            name: 'Al-Tustari',           lang: 'English' },
  { slug: 'en-kashf-al-asrar-tafsir',        name: 'Kashf Al-Asrar',       lang: 'English' },
  { slug: 'en-al-qushairi-tafsir',           name: 'Al-Qushairi',          lang: 'English' },
  { slug: 'en-kashani-tafsir',               name: 'Kashani',              lang: 'English' },
  // Arabic
  { slug: 'ar-tafsir-ibn-kathir',            name: 'ابن كثير',              lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-al-tabari',             name: 'الطبري',                lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-al-mukhtasar',          name: 'المختصر',               lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-as-saadi',              name: 'السعدي',                lang: 'العربية', rtl: true },
  { slug: 'ar-tafseer-al-qurtubi',           name: 'القرطبي',               lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-al-baghawi',            name: 'البغوي',                lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-al-wasit',              name: 'الوسيط',                lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-muyassar',              name: 'الميسّر',               lang: 'العربية', rtl: true },
  { slug: 'ar-tafsir-al-jalalayn',           name: 'الجلالين',              lang: 'العربية', rtl: true },
  { slug: 'ar-tafseer-tanwir-al-miqbas',     name: 'تنوير المقباس',         lang: 'العربية', rtl: true },
  { slug: 'tafsir-al-razi',                  name: 'الرازي',                lang: 'العربية', rtl: true },
  { slug: 'tafsir-al-baydawi',               name: 'البيضاوي',              lang: 'العربية', rtl: true },
  { slug: 'al-kashshaf-al-zamakhshari',      name: 'الكشاف (الزمخشري)',     lang: 'العربية', rtl: true },
  { slug: 'tafsir-al-alusi',                 name: 'الألوسي',               lang: 'العربية', rtl: true },
  { slug: 'fath-al-qadir-al-shawkani',       name: 'فتح القدير (الشوكاني)', lang: 'العربية', rtl: true },
  { slug: 'tafsir-al-nasafi',                name: 'النسفي',                lang: 'العربية', rtl: true },
  { slug: 'adwa-al-bayan',                   name: 'أضواء البيان',          lang: 'العربية', rtl: true },
  // Urdu
  { slug: 'ur-tafseer-ibn-e-kaseer',         name: 'ابن کثیر',              lang: 'اردو', rtl: true },
  { slug: 'ur-tafsir-bayan-ul-quran',        name: 'بیان القرآن',           lang: 'اردو', rtl: true },
  { slug: 'ur-tafsir-as-saadi-urdu',         name: 'السعدی',                lang: 'اردو', rtl: true },
  { slug: 'ur-tafisr-fathul-majid',          name: 'فتح المجید',            lang: 'اردو', rtl: true },
  { slug: 'ur-tafsir-fe-zalul-quran-syed-qatab', name: 'فی ظلال القرآن',   lang: 'اردو', rtl: true },
  { slug: 'ur-tazkirul-quran',               name: 'تذکیر القرآن',          lang: 'اردو', rtl: true },
  // French
  { slug: 'french-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'Français' },
  // Bengali
  { slug: 'bn-tafseer-ibn-e-kaseer',         name: 'Ibn Kathir',           lang: 'বাংলা' },
  { slug: 'bengali-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'বাংলা' },
  { slug: 'bn-tafsir-ahsanul-bayaan',        name: 'Ahsanul Bayaan',       lang: 'বাংলা' },
  { slug: 'bn-tafsir-abu-bakr-zakaria',      name: 'Abu Bakr Zakaria',     lang: 'বাংলা' },
  { slug: 'bn-tafisr-fathul-majid',          name: 'Fathul Majid',         lang: 'বাংলা' },
  // Indonesian
  { slug: 'indonesian-mokhtasar',            name: 'Al-Mukhtasar',         lang: 'Indonesia' },
  { slug: 'id-tafsir-as-saadi',              name: 'As-Saadi',             lang: 'Indonesia' },
  { slug: 'in-tafsir-jalalayn',              name: 'Jalalayn',             lang: 'Indonesia' },
  // Turkish
  { slug: 'tr-tafsir-ibne-kathir',           name: 'Ibn Kathir',           lang: 'Türkçe' },
  { slug: 'turkish-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Türkçe' },
  { slug: 'turkish-tafsir-as-saadi-turkish', name: 'As-Saadi',             lang: 'Türkçe' },
  // Russian
  { slug: 'ru-tafsir-ibne-kahtir',           name: 'Ibn Kathir',           lang: 'Русский' },
  { slug: 'russian-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Русский' },
  { slug: 'ru-tafseer-al-saddi',             name: 'As-Saadi',             lang: 'Русский' },
  // Persian
  { slug: 'persian-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'فارسی', rtl: true },
  // Pashto
  { slug: 'pashto-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'پښتو', rtl: true },
  // Kurdish
  { slug: 'kurd-tafsir-rebar',               name: 'Rebar',                lang: 'Kurdî', rtl: true },
  { slug: 'kurdish-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Kurdî', rtl: true },
  // Uighur
  { slug: 'uyghur-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'ئۇيغۇرچە', rtl: true },
  // Hindi
  { slug: 'hindi-mokhtasar',                 name: 'Al-Mukhtasar',         lang: 'हिन्दी' },
  // Spanish
  { slug: 'spanish-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Español' },
  // Italian
  { slug: 'italian-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Italiano' },
  // Albanian
  { slug: 'sq-saadi',                        name: 'As-Saadi',             lang: 'Shqip' },
  // Bosnian
  { slug: 'bosnian-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Bosanski' },
  // Serbian
  { slug: 'serbian-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Српски' },
  // Malayalam
  { slug: 'malayalam-mokhtasar',             name: 'Al-Mukhtasar',         lang: 'മലയാളം' },
  // Tamil
  { slug: 'tamil-mokhtasar',                 name: 'Al-Mukhtasar',         lang: 'தமிழ்' },
  // Telugu
  { slug: 'telugu-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'తెలుగు' },
  // Assamese
  { slug: 'assamese-mokhtasar',              name: 'Al-Mukhtasar',         lang: 'অসমীয়া' },
  // Sinhala
  { slug: 'sinhalese-mokhtasar',             name: 'Al-Mukhtasar',         lang: 'සිංහල' },
  // Chinese
  { slug: 'chinese-mokhtasar',               name: 'Al-Mukhtasar',         lang: '中文' },
  // Japanese
  { slug: 'japanese-mokhtasar',              name: 'Al-Mukhtasar',         lang: '日本語' },
  // Central Khmer
  { slug: 'khmer-mokhtasar',                 name: 'Al-Mukhtasar',         lang: 'ខ្មែរ' },
  // Thai
  { slug: 'thai-mokhtasar',                  name: 'Al-Mukhtasar',         lang: 'ไทย' },
  // Vietnamese
  { slug: 'vietnamese-mokhtasar',            name: 'Al-Mukhtasar',         lang: 'Tiếng Việt' },
  // Tagalog
  { slug: 'tagalog-mokhtasar',               name: 'Al-Mukhtasar',         lang: 'Tagalog' },
  // Uzbek
  { slug: 'uzbek-mokhtasar',                 name: 'Al-Mukhtasar',         lang: 'Oʻzbek' },
  // Azeri
  { slug: 'azeri-mokhtasar',                 name: 'Al-Mukhtasar',         lang: 'Azərbaycan' },
  // Kyrgyz
  { slug: 'kyrgyz-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'Кыргызча' },
  // Fulah
  { slug: 'fulani-mokhtasar',                name: 'Al-Mukhtasar',         lang: 'Fulah' },
];

export const TAFSIR_LANGS = Array.from(new Set(TAFSIRS.map((t) => t.lang)));

// Which version of spa5k/tafsir_api to read. "main" follows whatever its owner
// pushes next, so a rename or reshuffle there would break tafsir in the app.
// Set this to a commit hash (40 hex characters) to freeze it on a known version.
export const TAFSIR_REF: string = 'main';
export const TAFSIR_CDN = `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@${TAFSIR_REF}/tafsir`;

// ── In-memory caches (survive surah navigation; cleared on page reload) ───────
// key `${slug}:${surah}:${ayah}` → tafsir text
export const tafsirCache: Record<string, string> = {};

export async function fetchAyahTafsir(slug: string, surah: number, ayah: number): Promise<string> {
  const key = `${slug}:${surah}:${ayah}`;
  if (tafsirCache[key] != null) return tafsirCache[key];
  const r = await fetch(`${TAFSIR_CDN}/${slug}/${surah}/${ayah}.json`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const raw = j && (j.text ?? j.tafsir);
  // Don't cache a reply in an unexpected shape (e.g. the source repo changed its
  // format): fail loudly so the reader shows an error instead of a blank tafsir.
  if (typeof raw !== 'string') throw new Error('Unexpected tafsir format');
  const text = raw;
  tafsirCache[key] = text;
  return text;
}

// Offline-store keys. "all" markers mean the WHOLE Quran is saved for a reciter / tafsir edition.
export const audioAllKey = (reciterId: string) => `all|${reciterId}`;
export const tafAllKey   = (slug: string) => `all|${slug}`;
export const tafKey      = (slug: string, surah: number) => `${slug}|${surah}`;
export const isNetErr    = (e: unknown) => e instanceof TypeError; // fetch() rejects with TypeError when offline

// Saved choices, shared by the settings card and the reader.
export const loadReciterId = () => {
  const saved = localStorage.getItem('quran:reciter');
  return RECITERS.some((r) => r.id === saved) ? saved! : RECITERS[0].id;
};
export const loadTafsirSlug = () => {
  const s = localStorage.getItem('quran:tafsir');
  return TAFSIRS.some((t) => t.slug === s) ? s : null;
};
export const loadRate = () => {
  const r = Number(localStorage.getItem('quran:rate'));
  return [0.75, 1, 1.25, 1.5].includes(r) ? r : 1;
};

// One shared <audio> element reused across surahs.
let audioEl: HTMLAudioElement | null = null;
export function getAudio(): HTMLAudioElement {
  if (!audioEl) audioEl = typeof Audio !== 'undefined' ? new Audio() : ({} as HTMLAudioElement);
  return audioEl;
}

// Translation/tafsir text arrives as HTML from third-party servers. Render it as
// plain text (the inert DOMParser document runs no scripts and loads nothing)
// so a tampered response can't inject script into the app's WebView.
export function htmlToText(html: unknown): string {
  const marked = String(html ?? '')
    .replace(/<sup[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n');
  const text = new DOMParser().parseFromString(marked, 'text/html').body.textContent || '';
  return text.replace(/\n{3,}/g, '\n\n').trim();
}
