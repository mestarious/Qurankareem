// Quran & Azan — app state types.

export interface MuslimState {
  /** Last known GPS fix, cached so prayer times + qibla work offline. */
  coords?: { lat: number; lng: number; ts: number; tz?: string; place?: string } | null;
  /** adhan calculation method key (see src/muslim/prayer.ts CALC_METHODS). */
  calcMethod?: string;
  madhab?: 'shafi' | 'hanafi';
  /**
   * When true (or unset) the calculation method + madhab are auto-derived from
   * the user's region each time a location is set, so azan times match the local
   * scientific authority. Set to false the moment the user picks a method/madhab
   * by hand, after which we never override their choice.
   */
  calcMethodAuto?: boolean;
  /**
   * High-latitude rule for Fajr/Isha when the sun doesn't reach the required
   * depression angle (far north/south). Undefined = adhan-js default for the method.
   */
  highLatRule?: 'middleOfNight' | 'seventhOfNight' | 'twilightAngle';
  /** Manual per-prayer time correction in minutes (can be negative). */
  adjustments?: Partial<Record<'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', number>>;
  /** Adhan playback loudness 0–100 (default 70). Applied by the native player. */
  adhanVolume?: number;
  /** Minutes before each prayer to fire a pre-adhan heads-up (0/undefined = off). */
  preAdhanMins?: number;
  /** Which prayers have an adhan reminder scheduled. */
  reminders?: Partial<Record<'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean>>;
  /**
   * Which adhan the prayer NOTIFICATION plays. One of the ADHAN tone ids
   * ('azan_makkah' | 'azan_madinah' | 'azan_aqsa' | 'azan_egypt') or 'silent'
   * for a soundless notification. Undefined defaults to 'azan_makkah'. Fajr
   * always uses its dedicated adhan unless this is 'silent'.
   */
  adhanTone?: string;
  /**
   * Full-adhan alarm at prayer time. When enabled, a real lock-screen alarm
   * (the native alarm engine) plays the chosen adhan recitation at each enabled
   * prayer's time. `tone` is a SOUND_FILES / assets/public/sounds id
   * (e.g. 'azan_makkah'); Fajr always uses the dedicated Fajr adhan.
   */
  azanAlarm?: {
    enabled: boolean;
    /** 'azan' = full adhan recitation; 'voice' = short spoken "It's time to pray …". */
    mode?: 'azan' | 'voice';
    tone: string;
    prayers?: Partial<Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean>>;
  };
  /** Dhikr tap counts per YYYY-MM-DD. */
  dhikrDaily?: Record<string, number>;
  dhikrTotal?: number;
  /** Currently selected dhikr preset id + its running session count. */
  dhikrPreset?: string;
  dhikrSessionCount?: number;
  /** Bookmarked surah numbers (1-114). */
  quranBookmarks?: number[];
  quranLastRead?: { surah: number; ayah: number } | null;
  /** Daily "read Quran" reminder notification. */
  quranReminder?: { enabled: boolean; hour: number; minute: number };
  /** Night/Ramadan alarms at the Suhoor-end, Iftar, and last-third-of-night times. */
  extraAlarms?: { suhoor?: boolean; iftar?: boolean; tahajjud?: boolean };
  /** Morning & evening adhkar reminder notifications. */
  adhkarReminders?: {
    morning?: { enabled: boolean; hour: number; minute: number };
    evening?: { enabled: boolean; hour: number; minute: number };
  };
  /** Sunnah fasting reminder (evening before each recommended fast day). */
  fastingReminders?: { enabled: boolean; hour: number; minute: number };
  /** Fasting log: YYYY-MM-DD -> true when the day was fasted. */
  fasts?: Record<string, boolean>;
  /** Salah tracker: YYYY-MM-DD -> { fajr, dhuhr, asr, maghrib, isha } -> prayed? */
  salahLog?: Record<string, Partial<Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean>>>;
  /** Prayers explicitly answered "No" on the check-in: YYYY-MM-DD -> prayer -> missed. */
  salahMissed?: Record<string, Partial<Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', boolean>>>;
  /** Check-ins the user postponed: "YYYY-MM-DD:prayer" -> epoch ms to ask again. */
  salahAskLater?: Record<string, number>;
  /** How each prayer answered "Yes" was prayed: in congregation, alone on time, or late. */
  salahHow?: Record<string, Partial<Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', 'jamaah' | 'ontime' | 'late'>>>;
  /** Scheduled lock: these apps lock automatically on the chosen days, within each time range. */
  lockSchedule?: { enabled: boolean; apps: string[]; slots: { id: number; days: number[]; start: string; end: string }[] };
  /** Lock-screen wallpaper showing the day (prayers, tasks, Quran, Hijri year). */
  lockWallpaper?: { enabled: boolean; theme?: 'night' | 'sand' | 'kaaba' };
  /** Prayer-time app lock: these packages lock at each adhan until the prayer is answered "Yes, I prayed". */
  prayerLock?: { enabled: boolean; apps: string[] };
  /** Fajr system: wake-up alarm with a mission after the Fajr adhan, and a bedtime app lock until Fajr. */
  fajr?: { wakeMission?: 'none' | 'dismiss_math' | 'dismiss_shake' | 'dismiss_typing' | 'dismiss_taptap' | 'dismiss_memory' | 'dismiss_tasbih' | 'dismiss_walk_steps';
           wakeOffsetMin?: number; wakeTasbihCount?: number; wakeStepsCount?: number; bedtimeLock?: boolean; bedtime?: string; wakeDhikrMigrated?: boolean; wakeTasbihMigrated?: boolean };
  /** Seasonal challenge checklist per YYYY-MM-DD (Dhul-Hijjah: fast, takbir, dhikr, sadaqah, eid, qurbani). */
  seasonLog?: Record<string, Partial<Record<'fast' | 'takbir' | 'dhikr' | 'sadaqah' | 'qurbani' | 'eid', boolean>>>;
  /** After each "Yes, I prayed", invite the user to read one page of Quran. */
  pageAfterPrayer?: boolean;
  /** Khatm planner: read the whole Mushaf (604 pages) between startYmd and targetYmd. */
  khatm?: { startYmd: string; targetYmd: string; startPage?: number; doneYmd?: string };
  /** Quran reading per YYYY-MM-DD: ayahs read per surah ("surah" -> ayah numbers), Mushaf pages read, surahs listened to. */
  quranReadLog?: Record<string, { read?: Record<string, number[]>; pages?: string[]; listened?: number[] }>;
  /** Outstanding make-up (Qada) prayers to repay, counted per prayer. */
  qada?: Partial<Record<'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha', number>>;
  /** Bookmarked dua IDs. */
  duaFavorites?: string[];
  /** Bookmarked hadith IDs. */
  hadithBookmarks?: number[];
  /** Memorized surah IDs for Quran memorization tracker. */
  quranMemo?: number[];
  /** Adhkar completion log: YYYY-MM-DD → { morning, evening } session done flags. */
  adhkarLog?: Record<string, { morning?: boolean; evening?: boolean }>;
  /** One-line good deed notes per YYYY-MM-DD. */
  goodDeeds?: Record<string, string>;
  /** User-edited daily targets for the habit tracker. */
  habitTargets?: { quranPages?: number; sunnahRakats?: number };
  /** Daily habit log per YYYY-MM-DD. */
  habitLog?: Record<string, { sadaqah?: boolean; sunnah?: number; fast?: boolean }>;
  /** Ramadan daily goal log per YYYY-MM-DD. */
  ramadanLog?: Record<string, { quranPages?: number; tarawih?: boolean; tahajjud?: boolean; sadaqah?: boolean; iftarFamily?: boolean }>;
}

export type ThemeId = 'cream' | 'teal' | 'burgundy' | 'night';

export interface AppState {
  /** UI language ('en' | 'ar' | …, see i18n.ts). */
  language?: string;
  languageSelected?: boolean;
  theme?: ThemeId;
  /** Current screen. Only 'main' is used; kept for components that check it. */
  screen: 'main';
  /** Bottom-nav tab. */
  tab: 'home' | 'quran' | 'qibla' | 'tasbeeh' | 'settings';
  /** Present so shared components (prayer check-in) can test for onboarding. */
  name?: string;
  activeAlarm?: unknown;
  activeAzanAlarm?: { id: number; prayerKey: string } | null;
  /** One-shot request for the Quran tab to open a section. */
  muslimOpenSection?: string;
  muslim?: MuslimState;
}
