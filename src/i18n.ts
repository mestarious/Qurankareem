export type LangCode = 'en' | 'ar';

export interface Language {
  code: LangCode;
  label: string;
  native: string;
  flag: string;
  rtl?: boolean;
}

export const LANGUAGES: Language[] = [
  { code: 'en', label: 'English', native: 'English', flag: '🇺🇸' },
  { code: 'ar', label: 'Arabic', native: 'العربية', flag: '🇸🇦', rtl: true },
];

export const TRANSLATIONS: Record<LangCode, Record<string, string>> = {
  en: {
    nav_profile: 'Home',
    nav_tasks: 'Alarm',
    nav_focus: 'Focus',
    nav_muslim: 'Muslim',
    nav_journal: 'My Diary',
    nav_block: 'Block',
    tab_profile_h1: 'MUSLIM',
    tab_profile_h2: '360',
    tab_tasks_h1: 'REMIND',
    tab_tasks_h2: 'ERS',
    tab_focus_h1: 'BECOME ',
    tab_focus_h2: 'BETTER',
    tab_journal_h1: 'YOUR ',
    tab_journal_h2: 'DIARY',
    tab_block_h1: 'BLO',
    tab_block_h2: 'CK',
    menu_quick_actions: 'Quick Actions',
    menu_start_focus: 'Start Focus',
    menu_start_focus_sub: 'Deep work session',
    menu_alarms: 'Alarms',
    menu_alarms_sub: 'Set commitment alarm',
    menu_shop: 'Reward Shop',
    menu_shop_sub: 'Spend your Noor',
    menu_share: 'Share Progress',
    menu_share_sub: 'Share your progress',
    menu_checkin: 'Check-in',
    menu_checkin_sub: 'Reassess your state',
    menu_settings: 'Settings',
    menu_light_mode: 'Light Mode',
    menu_dark_mode: 'Dark Mode',
    menu_language: 'Language',
    menu_language_sub: 'Change app language',
    menu_privacy: 'Privacy Policy',
    menu_terms: 'Terms of Use',
    menu_disclaimer: 'Disclaimer',
    menu_about: 'About Quran & Azan',
    lang_picker_title: 'Choose Language',
    lang_picker_sub: 'Select your preferred language',
    btn_continue: 'Continue',
    btn_save: 'Save',
    btn_cancel: 'Cancel',
    btn_back: 'Back',
    btn_done: 'Done',
    btn_close: 'Close',
    greeting_morning: 'Good morning',
    greeting_afternoon: 'Good afternoon',
    greeting_evening: 'Good evening',
    tasks_scheduled: 'Scheduled',
    tasks_anytime: 'Any Time',
    tasks_no_tasks: 'No commitments yet',
    tasks_add_hint: 'Tap + to add your first commitment',
    focus_start: 'Start Session',
    focus_stop: 'End Session',
  },
  ar: {
    nav_profile: 'الرئيسية',
    nav_tasks: 'المنبه',
    nav_focus: 'التركيز',
    nav_muslim: 'مسلم',
    nav_journal: 'يومياتي',
    nav_block: 'الحظر',
    tab_profile_h1: 'مسلم',
    tab_profile_h2: '٣٦٠',
    tab_tasks_h1: 'تذكي',
    tab_tasks_h2: 'رات',
    tab_focus_h1: 'كن ',
    tab_focus_h2: 'أفضل',
    tab_journal_h1: 'مذكّرا',
    tab_journal_h2: 'تك',
    tab_block_h1: 'حظ',
    tab_block_h2: 'ر',
    menu_quick_actions: 'إجراءات سريعة',
    menu_start_focus: 'ابدأ التركيز',
    menu_start_focus_sub: 'جلسة عمل عميق',
    menu_alarms: 'المنبهات',
    menu_alarms_sub: 'تعيين منبه الالتزام',
    menu_shop: 'متجر المكافآت',
    menu_shop_sub: 'أنفق نورك',
    menu_share: 'مشاركة التقدم',
    menu_share_sub: 'شارك تقدمك',
    menu_checkin: 'تسجيل دخول',
    menu_checkin_sub: 'إعادة تقييم حالتك',
    menu_settings: 'الإعدادات',
    menu_light_mode: 'الوضع الفاتح',
    menu_dark_mode: 'الوضع الداكن',
    menu_language: 'اللغة',
    menu_language_sub: 'تغيير لغة التطبيق',
    menu_privacy: 'سياسة الخصوصية',
    menu_terms: 'شروط الاستخدام',
    menu_disclaimer: 'إخلاء المسؤولية',
    menu_about: 'عن مسلم 360',
    lang_picker_title: 'اختر اللغة',
    lang_picker_sub: 'اختر لغتك المفضلة',
    btn_continue: 'متابعة',
    btn_save: 'حفظ',
    btn_cancel: 'إلغاء',
    btn_back: 'رجوع',
    btn_done: 'تم',
    btn_close: 'إغلاق',
    greeting_morning: 'صباح الخير',
    greeting_afternoon: 'مساء الخير',
    greeting_evening: 'مساء النور',
    tasks_scheduled: 'مجدول',
    tasks_anytime: 'في أي وقت',
    tasks_no_tasks: 'لا توجد التزامات',
    tasks_add_hint: 'اضغط + لإضافة أول التزام',
    focus_start: 'بدء الجلسة',
    focus_stop: 'إنهاء الجلسة',
  },
};

export function t(lang: LangCode, key: string): string {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

/**
 * Returns a bilingual picker: `A(arabic, english)` → the string for the active
 * language. Used everywhere as `const A = arHelper(lang); A('عربي','English')`.
 */
let currentUiLang: LangCode = 'en';
/** App sets this every render so shared widgets without AppState (e.g. ConfirmDialog) can localize. */
export function setUiLang(lang: LangCode): void { currentUiLang = lang; }
export function uiLang(): LangCode { return currentUiLang; }

export function arHelper(lang: LangCode): <T>(ar: T, en: T) => T {
  return <T>(ar: T, en: T) => (lang === 'ar' ? ar : en);
}

/**
 * Returns a number formatter that renders Arabic-Indic digits in Arabic mode.
 * Accepts a number or an already-formatted string. `const N = numHelper(lang)`.
 */
export function numHelper(lang: LangCode): (n: number | string) => string {
  const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return (n: number | string) => {
    const s = String(n);
    if (lang !== 'ar') return s;
    return s.replace(/[0-9]/g, d => AR_DIGITS[Number(d)]);
  };
}

/**
 * Diagnostic / coaching narration shown line-by-line during onboarding.
 * Mix of plain strings and small templating functions.
 */
export interface OnboardingMsgs {
  step1:  string;
  step2:  (name: string, screenHours: string) => string;
  step3:  string;
  step4:  string;
  step5:  string;
  step6:  (name: string, screenHours: string) => string;
  step7:  string;
  step9:  (name: string) => string;
  step10: string;
  diagVerdict: (name: string) => string;
  launchMsg:   (ego: string, loser: string) => string;
}

/** A motivational quote card. Mirrors the `Quote` shape in utils.ts. */
export interface LangQuote { t: string; icon: string; stat: string; c: string; }

/**
 * Localized motivational quotes. Returns Arabic quotes in Arabic mode; returns
 * undefined for English so callers fall back to the canonical English QUOTES
 * list (via `getLangQuotes(lang) ?? QUOTES`).
 */
export function getLangQuotes(lang: LangCode): LangQuote[] | undefined {
  if (lang !== 'ar') return undefined;
  return [
    { t: 'بعد ٥ سنوات سيكون لديك إمّا أعذار وإمّا نتائج. أنت تختار الآن.', icon: '⏰', stat: 'كل لحظة تأجيل هي صوت ضدّ نفسك المستقبلية.', c: 'red' },
    { t: 'نفسك المستقبلية تراقبك الآن. لا تجعلها تندم على هذه اللحظة.', icon: '👁️', stat: 'ما تبنيه اليوم يحدّد من ستكون بعد خمس سنوات.', c: 'gold' },
    { t: 'لا أحد قادم لإنقاذك. ليس غداً ولا الأسبوع القادم. لا أحد.', icon: '🚨', stat: 'الناجحون هم من توقّفوا عن انتظار الشعور بالجاهزية.', c: 'red' },
    { t: 'ألم الانضباط يزن غرامات. ألم الندم يزن أطناناً.', icon: '⚖️', stat: 'معظم الناس يبالغون في تقدير ما يمكنهم فعله في يوم، ويقلّلون مما يمكنهم فعله في عام.', c: 'gold' },
    { t: 'لست متعباً. أنت ملول ومشتّت وتبحث عن مخرج. ابدأ على أي حال.', icon: '🔥', stat: 'الفعل يصنع الحافز، والحافز لا يصنع الفعل.', c: 'red' },
    { t: 'أعذارك مُتقنة التمرين. نتائجك ليست كذلك. تلك هي المشكلة.', icon: '🎭', stat: 'الانضباط هو جسر بين الأهداف والإنجاز.', c: 'red' },
  ];
}

export function getOnboardingMsgs(lang: LangCode): OnboardingMsgs {
  const nm = (n: string) => (n && n.trim() ? n.trim() : (lang === 'ar' ? 'صديقي' : 'friend'));
  if (lang === 'ar') {
    return {
      step1:  'فتحت هذا لأن شيئاً لا يعمل. شيء يتراجع باستمرار. هذه الصدق وحده هو ما يجعل ما يلي ممكناً.',
      step2:  (name, hrs) => `${nm(name)}، ${hrs} يومياً. قبل أن نتابع — تأكد أنك تشعر فعلاً بما يعنيه هذا الرقم.`,
      step3:  'الآن عمليات الرفع. كل منها لا يكلّف وقتاً فحسب — بل تحطّم الحالة الذهنية التي تحتاجها لبناء أي شيء حقيقي.',
      step4:  'لماذا تمتد يدك إليه؟ المحرّك هو ما استغله الإدمان. سمِّه — وستبدأ في امتلاكه.',
      step5:  'هذا هو الجزء الأصعب. ما الذي كلّفك إياه التمرير فعلاً؟ كن صادقاً. لن يرى هذا أحد سواك.',
      step6:  (name, hrs) => `${nm(name)}، استعادة ${hrs} يومياً لا تتعلق بالإرادة. دماغك يحتاج للتغيير أولاً. إليك كيف يبدو ذلك فعلاً.`,
      step7:  'كل صباح تواجه اختياراً بين نسختين منك. المعركة حقيقية — وتبدأ قبل أن تخرج من السرير.',
      step9:  (name) => `${nm(name)}، من تصبح حين تفوز كل يوم؟ ليس من تريد أن تكون — من أنت حين تكون في أفضل حالاتك؟`,
      step10: 'الآن سمِّ ما تحاربه. النسخة الكسولة تعمل دون رادع. تحتاج لوجه — لاسم. أعطِها واحداً.',
      diagVerdict: (name) => `${nm(name)}، بياناتك جاهزة. هذه الصورة غير المفلترة لأين ذهب انتباهك — وما الذي كلّفك إياه.`,
      launchMsg:   (ego, loser) => `«${ego}» موجود. «${loser}» هو المقاومة. المتغير الوحيد المتبقي هو التنفيذ. يبدأ الآن.`,
    };
  }
  return {
    step1:  "You opened this because something isn't working. Something keeps slipping. That honesty is the only thing that makes what happens next possible.",
    step2:  (name, hrs) => `${nm(name)}, ${hrs} a day. Before we move on — let's make sure you actually feel what that number means.`,
    step3:  "Now the pickups. Each one doesn't just cost time — it shatters the mental state you need to build anything real.",
    step4:  "Why does your hand reach for it? The trigger is what the algorithm exploited. Name it — and you begin to own it.",
    step5:  "This is the hardest part. What has the scrolling actually cost you? Be honest. No one else will see this.",
    step6:  (name, hrs) => `${nm(name)}, reclaiming ${hrs} a day isn't about willpower. Your brain has to change first. Here's what that actually looks like.`,
    step7:  "Every morning you face a choice between two versions of yourself. The battle is real — and it starts before you even get out of bed.",
    step9:  (name) => `${nm(name)}, who do you become when you win every day? Not who you want to be — who are you when you're actually at your best?`,
    step10: "Now name what you're fighting. The lazy version has been running unchecked. It needs a face — a name. Give it one.",
    diagVerdict: (name) => `${nm(name)}, your data is in. This is the unfiltered picture of where your attention has been going — and what it has been costing you.`,
    launchMsg:   (ego, loser) => `"${ego}" exists. "${loser}" is the resistance. The only variable left is execution. It starts now.`,
  };
}

/** Locale-aware date text (Arabic month names + Arabic-Indic digits in Arabic). Returns '' for invalid dates. */
export function fmtDate(lang: LangCode, d: Date | string | number, opts: Intl.DateTimeFormatOptions): string {
  const date = d instanceof Date ? d : new Date(d);
  if (isNaN(date.getTime())) return '';
  return numHelper(lang)(date.toLocaleDateString(lang === 'ar' ? 'ar' : 'en', opts));
}
