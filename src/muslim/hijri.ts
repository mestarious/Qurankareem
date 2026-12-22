// Offline Hijri (Umm al-Qura) date helpers via Intl — no library, no network.

export const HIJRI_MONTHS: { en: string; ar: string }[] = [
  { en: 'Muharram', ar: 'محرّم' },
  { en: 'Safar', ar: 'صفر' },
  { en: 'Rabi al-Awwal', ar: 'ربيع الأول' },
  { en: 'Rabi al-Thani', ar: 'ربيع الآخر' },
  { en: 'Jumada al-Ula', ar: 'جمادى الأولى' },
  { en: 'Jumada al-Akhirah', ar: 'جمادى الآخرة' },
  { en: 'Rajab', ar: 'رجب' },
  { en: 'Shaban', ar: 'شعبان' },
  { en: 'Ramadan', ar: 'رمضان' },
  { en: 'Shawwal', ar: 'شوّال' },
  { en: 'Dhul-Qadah', ar: 'ذو القعدة' },
  { en: 'Dhul-Hijjah', ar: 'ذو الحجة' },
];

export interface HijriDate {
  day: number;
  month: number; // 1-12
  year: number;
}

const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
});

export function toHijri(date: Date): HijriDate {
  // Intl gives parts in the Islamic calendar; parse them back to numbers.
  const parts = fmt.formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  return { day: get('day'), month: get('month'), year: get('year') };
}

export function hijriMonthLabel(month: number, lang: 'en' | 'ar' = 'en'): string {
  const m = HIJRI_MONTHS[(month - 1 + 12) % 12];
  return lang === 'ar' ? m.ar : m.en;
}

export function fmtHijri(h: HijriDate, lang: 'en' | 'ar' = 'en'): string {
  // "AH" (Anno Hegirae) is a Latin abbreviation; Arabic marks the year with هـ.
  return `${h.day} ${hijriMonthLabel(h.month, lang)} ${h.year} ${lang === 'ar' ? 'هـ' : 'AH'}`;
}

/** The Sunnah-recommended fast on this date, if any. Never on days when fasting is forbidden. */
export function fastingHint(date: Date): { reason: string; reasonAr: string } | null {
  const h = toHijri(date);
  const dow = date.getDay(); // 0 Sun .. 6 Sat
  if (h.month === 9) return { reason: 'Ramadan', reasonAr: 'رمضان' };
  // Eid al-Fitr, Eid al-Adha and the three days of Tashreeq: fasting is forbidden.
  if ((h.month === 10 && h.day === 1) || (h.month === 12 && h.day >= 10 && h.day <= 13)) return null;
  if (h.month === 12 && h.day === 9) return { reason: 'Day of Arafah', reasonAr: 'يوم عرفة' };
  if (h.month === 1 && (h.day === 9 || h.day === 10)) return { reason: 'Ashura', reasonAr: 'عاشوراء' };
  if (h.day >= 13 && h.day <= 15) return { reason: 'Ayyam al-Beed (White Days)', reasonAr: 'الأيام البيض' };
  if (h.month === 10 && h.day <= 7) return { reason: 'Shawwal (6 days)', reasonAr: 'ستة أيام من شوال' };
  if (dow === 1) return { reason: 'Monday (Sunnah)', reasonAr: 'الاثنين (سنة)' };
  if (dow === 4) return { reason: 'Thursday (Sunnah)', reasonAr: 'الخميس (سنة)' };
  return null;
}

export function ymd(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
