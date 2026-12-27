// Prayer/adhan reminders via @capacitor/local-notifications — a single
// cross-platform API that schedules real OS notifications on both Android and
// iOS. We deliberately use this instead of the Android-only native alarm engine
// so the Muslim tab works on iOS with zero extra native code.
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import type { MuslimState } from '../types';
import { computeDay, dateInTz, fmtTime, REMINDER_PRAYERS, PRAYER_LABELS } from './prayer';
import { fastingHint } from './hijri';
import { todayYmd, setPrayerStatus } from './prayerLog';
import AppBlocker from '../plugins/AzanNative';

/**
 * Push the upcoming prayer schedule to the native persistent-notification
 * service so the always-visible status-bar notification shows the next prayer
 * time (instead of step count). Steps keep counting in the background.
 */
export async function pushPrayerScheduleToNotification(
  m: MuslimState | undefined,
  lang: 'en' | 'ar' = 'en',
): Promise<void> {
  if (!Capacitor.isNativePlatform() || !m?.coords) return;
  const now = new Date();
  const entries: { label: string; timeStr: string; atMs: number }[] = [];
  // A month ahead, so the countdown keeps running even if the app isn't opened.
  for (let dayOffset = 0; dayOffset < 30; dayOffset++) {
    const day = computeDay(m, now, dayOffset);
    if (!day) continue;
    for (const key of REMINDER_PRAYERS) {
      const at = day.times[key];
      entries.push({
        label: PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en'],
        timeStr: fmtTime(at, lang, m.coords.tz),
        atMs: at.getTime(),
      });
    }
  }
  entries.sort((a, b) => a.atMs - b.atMs);
  try { await AppBlocker.setPrayerSchedule({ json: JSON.stringify(entries) }); } catch { /* ignore */ }
}

// Stable notification ids per prayer so re-scheduling replaces cleanly.
const IDS: Record<string, number> = { fajr: 3101, dhuhr: 3102, asr: 3103, maghrib: 3104, isha: 3105 };

// "Did you pray?" check-in notifications, fired 45 min after each prayer time.
// Own id band (3201–3205, +10 for tomorrow) so they clear/replace independently.
const CHECKIN_IDS: Record<string, number> = { fajr: 3201, dhuhr: 3202, asr: 3203, maghrib: 3204, isha: 3205 };
// Pre-adhan "prayer is coming" heads-up, N minutes before each prayer. Own id
// band (3301–3305, +10 for tomorrow).
const PRE_ADHAN_IDS: Record<string, number> = { fajr: 3301, dhuhr: 3302, asr: 3303, maghrib: 3304, isha: 3305 };
// Minutes after prayer time to ask "did you pray?".
const CHECKIN_DELAY_MS = 45 * 60 * 1000;

// ── Full-adhan alarm at prayer time ─────────────────────────────────────────
// Distinct native-alarm id per prayer × day (today=+0, tomorrow=+1). Kept in a
// dedicated 51000xx band so we can cancel the whole set cleanly on every re-sync.
//
// CRITICAL: these ids MUST be >= 100000. AlarmReceiver routes any id < 100000 to
// the SILENT retention-notification path (a tray notification, no sound) — the
// loud AlarmRingService only runs for ids >= 100000. The band also sits above the
// commitment-alarm range [100000, 999999] (100000 + id%900000) and far below the
// Date.now()-based wake-alarm ids, so it can't collide with either.
export const AZAN_BASE: Record<string, number> = { fajr: 5100001, dhuhr: 5100002, asr: 5100003, maghrib: 5100004, isha: 5100005 };
// Independent alarm slots per prayer, so one lost alarm can't break the next day.
export const ALARM_DAYS = 7;
// Each slot also carries its later dates (every ALARM_DAYS days for a year). The
// native side re-arms the next one when a slot fires, so the adhan keeps coming
// even if the app is never opened again.
const YEAR_DAYS = 366;
const DAY_OFFSETS = Array.from({ length: ALARM_DAYS }, (_, d) => d);
// id = base + slot*10 -> 5100001..5100065, inside the 5100000-5110000 adhan band.
export const AZAN_ALL_IDS: number[] = REMINDER_PRAYERS.flatMap(k => DAY_OFFSETS.map(d => AZAN_BASE[k] + d * 10));

export type AlarmOpts = Parameters<typeof AppBlocker.scheduleAlarm>[0];

/** Folds alarms that share an id into one: the first date rings, the rest follow. */
function foldSlots(plan: AlarmOpts[]): AlarmOpts[] {
  const slots = new Map<number, AlarmOpts>();
  for (const a of plan) {
    const first = slots.get(a.id);
    if (!first) slots.set(a.id, a);
    else (first.futureTimes ??= []).push(a.atMs);
  }
  return [...slots.values()];
}

// A year of days takes a moment to compute and both plans need it: keep the last one.
let calendarKey = '';
let calendar: ReturnType<typeof computeDay>[] = [];
/** Days -1 (last night's Tahajjud can still be ahead) to YEAR_DAYS. */
function alarmCalendar(m: MuslimState, now: number) {
  const key = JSON.stringify([dateInTz(m.coords?.tz, new Date(now)).toDateString(), m.coords, m.calcMethod,
    m.madhab, m.highLatRule, m.adjustments, new Date(now).getTimezoneOffset()]);
  if (key !== calendarKey) {
    calendar = Array.from({ length: YEAR_DAYS + 1 }, (_, i) => computeDay(m, new Date(now), i - 1));
    calendarKey = key;
  }
  return calendar;
}

// Suhoor ends at Fajr and Iftar is at Maghrib: the same minute as that adhan.
const EXTRA_WITH: Record<string, string | undefined> = { suhoor: 'fajr', iftar: 'maghrib' };
const EXTRA_LABEL: Record<string, { en: string; ar: string }> = {
  suhoor: { en: 'Suhoor ends', ar: 'نهاية السحور' },
  iftar: { en: 'Iftar time', ar: 'وقت الإفطار' },
  tahajjud: { en: 'Tahajjud', ar: 'التهجد' },
};
const EXTRA_KEYS = ['suhoor', 'iftar', 'tahajjud'] as const;
/** True when this prayer's audible adhan is armed. */
const adhanRings = (m: MuslimState | undefined, key: string) => adhanToneOf(m) !== 'silent' && prayerReminderOn(m, key);
const vibrateOn = (m: MuslimState | undefined) => m?.azanAlarm?.vibrate !== false;

/** The adhan alarms to book from `now`, one per prayer × slot, only for prayers
 *  that are on and times still ahead. Pure, so it can be tested. */
export function azanAlarmPlan(m: MuslimState | undefined, now = Date.now(), lang: 'en' | 'ar' = 'en'): AlarmOpts[] {
  if (!m?.coords) return [];
  // 'silent' -> no native adhan; syncPrayerReminders posts a notification instead.
  const toneId = adhanToneOf(m);
  if (toneId === 'silent') return [];
  const VALID = new Set(['azan_makkah', 'azan_madinah', 'azan_aqsa', 'azan_egypt']);
  const toneSound = VALID.has(toneId) ? toneId : 'azan_makkah';
  const out: AlarmOpts[] = [];
  alarmCalendar(m, now).forEach((day, i) => {
    const slot = (i - 1) % ALARM_DAYS;
    if (!day || slot < 0) return;
    for (const key of REMINDER_PRAYERS) {
      // Only prayers whose reminder is on — the same rule the settings UI shows.
      if (!prayerReminderOn(m, key)) continue;
      const atMs = day.times[key].getTime();
      if (!(atMs > now)) continue; // passed, or no such time this far north
      const extra = EXTRA_KEYS.find(k => EXTRA_WITH[k] === key && m.extraAlarms?.[k]);
      const name = PRAYER_LABELS[key][lang];
      out.push({
        id: AZAN_BASE[key] + slot * 10,
        atMs,
        task: (lang === 'ar' ? `أذان ${name}` : `${name} Adhan`) + (extra ? ` · ${EXTRA_LABEL[extra][lang]}` : ''),
        sound: key === 'fajr' ? 'azan_fajr' : toneSound,
        days: [],
        mission: 'dismiss_auto_dismiss',
        missionAutoDismissSecs: 300,
        snoozeEnabled: false,
        vibration: vibrateOn(m),
      });
    }
  });
  return foldSlots(out);
}

/**
 * Schedule (or clear) a real lock-screen adhan alarm at each enabled prayer
 * time. Uses the native alarm engine — the same OEM-resistant path the app's
 * wake alarms use — so the adhan actually plays at prayer time even when the
 * app is closed. Fajr always uses the dedicated Fajr adhan (with the Tathwīb);
 * the other prayers use the user's chosen tone. Adhan tones play once (the
 * native ring service detects the "azan" prefix) and the alarm auto-dismisses.
 */
export function syncAzanAlarms(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  return queued(() => armBand(AZAN_ALL_IDS, azanAlarmPlan(m, Date.now(), lang)));
}

// Syncs overlap (launch + screen mount + each toggle). Run one at a time, or an
// older run still arming re-adds an alarm the newer one just cancelled.
let alarmQueue: Promise<void> = Promise.resolve();
function queued(job: () => Promise<void>): Promise<void> {
  alarmQueue = alarmQueue.then(job, job);
  return alarmQueue;
}

// What this process last armed per id ('' = cancelled). Only changed slots are
// touched, so opening the app never clears an alarm that is about to ring.
const armed = new Map<number, string>();
async function armBand(allIds: number[], plan: AlarmOpts[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const wanted = new Map(plan.map(a => [a.id, a]));
  for (const id of allIds) {
    const opts = wanted.get(id);
    const sig = opts ? JSON.stringify(opts) : '';
    if (armed.get(id) === sig) continue;
    try {
      if (opts) await AppBlocker.scheduleAlarm(opts); else await AppBlocker.cancelAlarm({ id });
      armed.set(id, sig);
    } catch { armed.delete(id); /* retried on the next sync */ }
  }
}

/**
 * Fire the adhan ~`inSecs` seconds from now through the exact native path used
 * at real prayer time, so users can test it without waiting. Uses a dedicated
 * test id in the adhan band (routes through the no-full-screen adhan handler).
 */
export async function testAdhanNow(m: MuslimState | undefined, inSecs = 5): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const toneId = adhanToneOf(m);
  const VALID = new Set(['azan_makkah', 'azan_madinah', 'azan_aqsa', 'azan_egypt']);
  const t = VALID.has(toneId) ? toneId : 'azan_makkah'; // 'silent' → test with Makkah
  const sound = t; // public/sounds/azan_<x>.mp3 (native plays this copy)
  try { await AppBlocker.cancelAlarm({ id: 5109999 }); } catch { /* ignore */ }
  try {
    await AppBlocker.scheduleAlarm({
      id: 5109999,
      atMs: Date.now() + inSecs * 1000,
      task: 'Test Adhan',
      sound,
      days: [],
      mission: 'dismiss_auto_dismiss',
      missionAutoDismissSecs: 300,
      snoozeEnabled: false,
      vibration: vibrateOn(m),
    });
  } catch { /* ignore */ }
}

// Notification adhan tone → bundled raw sound (android/app/src/main/res/raw/
// adhan_<x>.mp3). A channel's sound is fixed at creation, so each tone gets its
// own channel; Fajr has a dedicated adhan and there is a soundless 'silent'
// channel. Bump CH_VER whenever the sound set changes so channels are recreated.
const ADHAN_SOUND: Record<string, string> = {
  azan_makkah:  'adhan_makkah.mp3',
  azan_madinah: 'adhan_madinah.mp3',
  azan_aqsa:    'adhan_aqsa.mp3',
  azan_egypt:   'adhan_egypt.mp3',
};
const CH_VER = 'v5';
const CH_PREFIX = `m360_adhan_${CH_VER}_`;

/**
 * Is this prayer's adhan/reminder on? The single source of truth for both the
 * scheduler and the settings UI — they drifted before (UI required === true and
 * showed every toggle OFF on a fresh install while the adhan was being armed).
 * `reminders` wins; `azanAlarm.prayers` is the fallback for older saved state.
 * Anything not explicitly false is ON.
 */
export function prayerReminderOn(m: MuslimState | undefined, key: string): boolean {
  const r = (m?.reminders as Record<string, boolean | undefined> | undefined)?.[key];
  if (r !== undefined) return r !== false;
  const legacy = ((m as any)?.azanAlarm?.prayers as Record<string, boolean | undefined> | undefined)?.[key];
  return legacy !== false;
}

/** Default adhan tone when none saved. */
export function adhanToneOf(m: MuslimState | undefined): string {
  return (m as any)?.adhanTone || 'azan_makkah';
}
/** The notification channel a prayer should fire on, given the chosen tone. */
export function adhanChannelId(tone: string, isFajr: boolean, vibrate = false): string {
  if (tone === 'silent') return CH_PREFIX + (vibrate ? 'silent_vibrate' : 'silent');
  if (isFajr) return CH_PREFIX + 'fajr';
  return CH_PREFIX + (ADHAN_SOUND[tone] ? tone : 'azan_makkah');
}

async function ensurePrayerChannel(): Promise<void> {
  // The audible adhan is played by the native alarm engine (syncAzanAlarms), not
  // by a channel sound, so only the two channels for the Silent option exist.
  try {
    await LocalNotifications.createChannel({
      id: adhanChannelId('silent', false), name: 'Prayer (silent)',
      description: 'Silent prayer-time notifications', importance: 2, visibility: 1, vibration: false,
    });
    // Android only vibrates on channels that may make sound, so this one plays a silent file.
    await LocalNotifications.createChannel({
      id: adhanChannelId('silent', false, true), name: 'Prayer (vibrate only)',
      description: 'Prayer-time notifications that vibrate without sound', importance: 4, visibility: 1,
      vibration: true, sound: 'silence.wav',
    });
  } catch { /* platform doesn't support channels */ }
  // A quieter channel for the "did you pray?" follow-up — default sound, not
  // the adhan, so it reads as a gentle check-in rather than a second call.
  try {
    await LocalNotifications.createChannel({
      id: 'qa_checkin',
      name: 'Prayer Check-in',
      description: 'Follow-up asking if you prayed, ~45 min after each prayer',
      importance: 4,
      vibration: true,
    });
  } catch {
    /* Channel already exists or platform doesn't support it */
  }
  // Gentle "prayer is coming" heads-up before the adhan (default sound).
  try {
    await LocalNotifications.createChannel({
      id: 'qa_preadhan',
      name: 'Pre-adhan reminder',
      description: 'A heads-up a few minutes before each prayer time',
      importance: 4,
      vibration: true,
    });
  } catch {
    /* Channel already exists or platform doesn't support it */
  }
}

// Yes/No action buttons for the check-in notification. Registered once per sync;
// the App-level listener ('localNotificationActionPerformed') logs the prayer.
async function registerPrayerCheckInActions(lang: 'en' | 'ar' = 'en'): Promise<void> {
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: 'PRAYER_CHECKIN',
          actions: [
            { id: 'PRAYED_YES', title: lang === 'ar' ? '✅ نعم، صلّيت' : '✅ Yes, prayed' },
            { id: 'PRAYED_NO', title: lang === 'ar' ? '❌ لا، فاتتني' : '❌ No, missed it', destructive: true },
          ],
        },
      ],
    });
  } catch {
    /* platform doesn't support action types */
  }
}

export async function hasPrayerNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (Capacitor.getPlatform() === 'android') {
    // Use the Android notification manager because the standard check can
    // report the wrong status on some devices.
    try { return (await AppBlocker.checkPermissions()).notifications; } catch { /* fall back */ }
  }
  try { return (await LocalNotifications.checkPermissions()).display === 'granted'; }
  catch { return false; }
}

async function ensureNotifPermission(): Promise<boolean> {
  if (!(await hasPrayerNotificationPermission())) return false;
  try { await ensurePrayerChannel(); return true; }
  catch { return false; }
}

/**
 * (Re)schedule today's remaining prayer reminders + tomorrow's set. Local
 * notifications don't support day-of-week adhan repetition with a custom sound
 * reliably across platforms, so we schedule concrete upcoming fire times and
 * refresh them whenever the Muslim tab opens.
 */
export async function syncPrayerReminders(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  if (!Capacitor.isNativePlatform() || !m?.coords) return;

  // Keep the persistent status-bar notification showing the next prayer time.
  // Done before the notification-permission gate so it works even if adhan
  // reminders are disabled.
  pushPrayerScheduleToNotification(m, lang).catch(() => {});

  // (Re)arm the full-adhan lock-screen alarms if the user enabled them. Runs
  // independently of the notification-permission gate — it uses the native
  // alarm engine, not local notifications.
  syncAzanAlarms(m, lang).catch(() => {});
  // Night/Ramadan alarms (Suhoor end, Iftar, Tahajjud) — native engine too.
  syncExtraPrayerAlarms(m, lang).catch(() => {});
  // Adhkar + Sunnah fasting reminders (re-armed each app open).
  syncAdhkarReminders(m, lang).catch(() => {});
  syncFastingReminders(m, lang).catch(() => {});

  const granted = await ensureNotifPermission();
  if (!granted) return;

  // Android: "Did you pray?" is a native heads-up notification whose Yes / No
  // buttons are answered without opening the app (PrayerCheckInReceiver).
  const nativeCheckIns = Capacitor.getPlatform() === 'android';
  if (nativeCheckIns) syncCheckIns(m, lang).catch(() => {});

  // Ensure the Yes/No check-in buttons exist before scheduling.
  await registerPrayerCheckInActions(lang);

  // Clear our previously scheduled prayer notifications + check-ins (all day
  // offsets: base id and the +10 "tomorrow" copy).
  try {
    const ourIds = new Set<number>();
    for (const base of [...Object.values(IDS), ...Object.values(CHECKIN_IDS), ...Object.values(PRE_ADHAN_IDS)]) {
      for (let d = 0; d < ALARM_DAYS; d++) ourIds.add(base + d * 10);
    }
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => ourIds.has(n.id));
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
  } catch {
    /* ignore */
  }

  const now = Date.now();
  const tone = adhanToneOf(m);          // which adhan the notification plays
  const silent = tone === 'silent';
  const toSchedule: any[] = [];
  // iOS keeps at most 64 pending notifications, so only Android gets the full week.
  const days = nativeCheckIns ? ALARM_DAYS : 2;
  for (let dayOffset = 0; dayOffset < days; dayOffset++) {
    const day = computeDay(m, new Date(now), dayOffset);
    if (!day) continue;
    const ymd = todayYmd(day.times.dhuhr); // day the check-in should log against
    for (const key of REMINDER_PRAYERS) {
      if (!prayerReminderOn(m, key)) continue;
      const at = day.times[key];
      if (!Number.isFinite(at.getTime())) continue;
      const isFajr = key === 'fajr';

      // When a tone is chosen, the audible adhan + its heads-up notification are
      // delivered by the reliable native alarm engine (syncAzanAlarms), so we do
      // NOT also post a local notification here (avoids a double alert). Only the
      // 'silent' option uses a local soundless notification at prayer time.
      if (silent && at.getTime() > now) {
        toSchedule.push({
          id: IDS[key] + dayOffset * 10, // distinct id for tomorrow's copy
          title: `${PRAYER_LABELS[key].en} • ${PRAYER_LABELS[key].ar}`,
          body: lang === 'ar' ? `حان وقت صلاة ${PRAYER_LABELS[key].ar}.` : `It's time for ${PRAYER_LABELS[key].en} prayer.`,
          schedule: { at, allowWhileIdle: true },
          smallIcon: 'ic_stat_icon', largeIcon: 'ic_notif_large', iconColor: '#059B52',
          channelId: adhanChannelId('silent', isFajr, vibrateOn(m)),
        });
      }

      // Optional pre-adhan heads-up N minutes before the prayer time.
      const preMins = Number((m as any).preAdhanMins) || 0;
      if (preMins > 0) {
        const preAt = new Date(at.getTime() - preMins * 60 * 1000);
        if (preAt.getTime() > now) {
          toSchedule.push({
            id: PRE_ADHAN_IDS[key] + dayOffset * 10,
            title: lang === 'ar' ? `${PRAYER_LABELS[key].ar} بعد ${preMins} دقيقة` : `${PRAYER_LABELS[key].en} in ${preMins} min`,
            body: lang === 'ar' ? `اقترب وقت صلاة ${PRAYER_LABELS[key].ar}.` : `${PRAYER_LABELS[key].en} (${PRAYER_LABELS[key].ar}) is in ${preMins} minutes.`,
            schedule: { at: preAt, allowWhileIdle: true },
            smallIcon: 'ic_stat_icon', largeIcon: 'ic_notif_large', iconColor: '#059B52',
            channelId: 'qa_preadhan',
          });
        }
      }

      // "Did you pray?" check-in 45 min later. Independent future-check — a
      // prayer that passed a few minutes ago still has a future check-in.
      const checkAt = new Date(at.getTime() + CHECKIN_DELAY_MS);
      if (!nativeCheckIns && checkAt.getTime() > now) {
        toSchedule.push({
          id: CHECKIN_IDS[key] + dayOffset * 10,
          title: lang === 'ar' ? PRAYER_LABELS[key].ar : PRAYER_LABELS[key].en,
          body: lang === 'ar' ? `هل صلّيت ${PRAYER_LABELS[key].ar}؟` : `Did you pray ${PRAYER_LABELS[key].en}?`,
          schedule: { at: checkAt, allowWhileIdle: true },
          actionTypeId: 'PRAYER_CHECKIN',
          extra: { prayerKey: key, ymd },
          smallIcon: 'ic_stat_icon', largeIcon: 'ic_notif_large', iconColor: '#059B52',
          channelId: 'qa_checkin',
        });
      }
    }
  }
  if (toSchedule.length) {
    try {
      await LocalNotifications.schedule({ notifications: toSchedule });
    } catch {
      // Retry without custom sound if the sound asset isn't bundled yet.
      try {
        await LocalNotifications.schedule({
          notifications: toSchedule.map(({ sound, ...n }) => n),
        });
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Android only: hand two weeks of "Did you pray …?" check-ins to the native
 * scheduler (45 min after each prayer). Yesterday's and today's passed ones stay
 * in the list so "Later" still works on a notification already showing. Prayers already answered are
 * skipped, so call again whenever salahLog / salahMissed change.
 */
const CHECKIN_DAYS = 14;
// Same id for the same prayer and date on every sync, so a re-sync replaces it.
const ANDROID_CHECKIN_BASE = 43001;
export function checkInId(prayer: typeof REMINDER_PRAYERS[number], ymd: string): number {
  return ANDROID_CHECKIN_BASE + REMINDER_PRAYERS.indexOf(prayer)
    + (Date.parse(ymd) / 86_400_000) % (CHECKIN_DAYS + 1) * 10;
}
export async function syncCheckIns(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  if (Capacitor.getPlatform() !== 'android' || !m?.coords) return;
  const ar = lang === 'ar';
  const now = Date.now();
  const items: any[] = [];
  for (let dayOffset = -1; dayOffset < CHECKIN_DAYS; dayOffset++) {
    const day = computeDay(m, new Date(now), dayOffset);
    if (!day) continue;
    const ymd = todayYmd(day.times.dhuhr);
    for (const key of REMINDER_PRAYERS) {
      if (!prayerReminderOn(m, key)) continue;
      const k = key as 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
      if (m.salahLog?.[ymd]?.[k] || m.salahMissed?.[ymd]?.[k]) continue;
      const at = day.times[key].getTime() + CHECKIN_DELAY_MS;
      if (!Number.isFinite(at)) continue;
      const name = PRAYER_LABELS[key][ar ? 'ar' : 'en'];
      items.push({
        id: checkInId(key, ymd), at, ymd, p: key,
        title: ar ? `هل صلّيت ${name}؟` : `Did you pray ${name}?`,
        body: ar ? 'اضغط «نعم» أو «لا» — لا حاجة لفتح التطبيق.' : 'Tap Yes or No — no need to open the app.',
        yes: ar ? '✅ نعم، صلّيت' : '✅ Yes, I prayed',
        no: ar ? '❌ لا' : '❌ No',
        later: ar ? '⏰ لاحقاً' : '⏰ Later',
      });
    }
  }
  try { await AppBlocker.scheduleCheckIns({ json: JSON.stringify(items) }); } catch { /* older native build */ }
}

/** Apply Yes / No answers tapped on the native check-in notifications. */
export async function applyCheckInAnswers(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return;
  try {
    const r = await AppBlocker.consumeCheckInAnswers();
    const list = JSON.parse(r?.json || '[]');
    if (!Array.isArray(list)) return;
    for (const a of list) {
      if (a?.ymd && a.p && (a.status === 'prayed' || a.status === 'missed')) setPrayerStatus(a.ymd, a.p, a.status);
    }
  } catch { /* older native build */ }
}

// ── Daily "read Quran" reminder ─────────────────────────────────────────────
const QURAN_REMINDER_ID = 3400;
export async function syncQuranReminder(m: MuslimState | undefined): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try { await LocalNotifications.cancel({ notifications: [{ id: QURAN_REMINDER_ID }] }); } catch { /* ignore */ }
  const r = (m as any)?.quranReminder;
  if (!r || !r.enabled) return;
  const granted = await ensureNotifPermission();
  if (!granted) return;
  try {
    await LocalNotifications.createChannel({
      id: 'qa_quran', name: 'Quran reminder',
      description: 'Daily reminder to read Quran', importance: 4, vibration: true,
    });
  } catch { /* ignore */ }
  try {
    await LocalNotifications.schedule({
      notifications: [{
        id: QURAN_REMINDER_ID,
        title: '📖 Quran',
        body: 'Time for your daily Quran reading — even a few verses counts.',
        schedule: { on: { hour: r.hour | 0, minute: r.minute | 0 }, allowWhileIdle: true },
        smallIcon: 'ic_stat_icon', largeIcon: 'ic_notif_large', iconColor: '#059B52',
        channelId: 'qa_quran',
      }],
    });
  } catch { /* ignore */ }
}

// ── Night / Ramadan alarms (Suhoor end · Iftar · Tahajjud) ──────────────────
// Dedicated id band (>= 100000, OUTSIDE the adhan band) so they ring as full
// wake alarms via the native engine. Times come from computeDay (suhoorEnds,
// iftar, lastThird). Cleared + re-armed on every sync so toggles take effect.
const EXTRA_BASE: Record<string, number> = { suhoor: 5200001, iftar: 5200002, tahajjud: 5200003 };
// Offset -1 is last night: after midnight its Tahajjud (last third) is still ahead.
const EXTRA_SLOTS = ALARM_DAYS + 1;
export const EXTRA_ALL_IDS: number[] = Object.values(EXTRA_BASE)
  .flatMap(base => Array.from({ length: EXTRA_SLOTS }, (_, s) => base + s * 10));
export function syncExtraPrayerAlarms(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  return queued(() => armBand(EXTRA_ALL_IDS, extraAlarmPlan(m, Date.now(), lang)));
}
export function extraAlarmPlan(m: MuslimState | undefined, now = Date.now(), lang: 'en' | 'ar' = 'en'): AlarmOpts[] {
  if (!m?.coords || !m.extraAlarms) return [];
  const SND: Record<string, string> = { suhoor: 'awakening', iftar: 'uplifting', tahajjud: 'awakening' };
  const out: AlarmOpts[] = [];
  for (const key of EXTRA_KEYS) {
    if (!m.extraAlarms[key]) continue;
    // Two alarms in the same minute cut each other off: the adhan carries this one's name.
    const together = EXTRA_WITH[key];
    if (together && adhanRings(m, together)) continue;
    alarmCalendar(m, now).forEach((day, i) => {
      const at = day && { suhoor: day.suhoorEnds, iftar: day.iftar, tahajjud: day.lastThird }[key].getTime();
      if (!at || !(at > now)) return;
      out.push({
        id: EXTRA_BASE[key] + (i % EXTRA_SLOTS) * 10,
        atMs: at,
        task: EXTRA_LABEL[key][lang],
        sound: SND[key],
        days: [],
        mission: 'dismiss_no_mission',
        snoozeEnabled: true,
        snoozeDurationMins: 5,
        vibration: vibrateOn(m),
      });
    });
  }
  return foldSlots(out);
}

// ── Morning & evening adhkar reminders ──────────────────────────────────────
// Dedicated adhkar alarm band (5400001 morning, 5400002 evening) — read by the
// native dismiss path to deep-link into the adhkar screen.
export const ADHKAR_ALARM_IDS = [5400001, 5400002];
// Queued like the adhan sync: an older run finishing late would re-arm a reminder just switched off.
export function syncAdhkarReminders(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  return queued(() => armAdhkar(m, lang));
}
async function armAdhkar(m: MuslimState | undefined, lang: 'en' | 'ar'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  // Clean up the old-style silent notifications and any existing adhkar alarms.
  for (const id of [3410, 3411]) { try { await LocalNotifications.cancel({ notifications: [{ id }] }); } catch { /* ignore */ } }
  const r = (m as any)?.adhkarReminders;
  // Only the switched-off ones: an enabled one is overwritten below, and may be ringing now.
  for (const [i, period] of (['morning', 'evening'] as const).entries()) {
    if (r?.[period]?.enabled) continue;
    try { await AppBlocker.cancelAlarm({ id: ADHKAR_ALARM_IDS[i] }); } catch { /* ignore */ }
  }
  if (!r || (!r.morning?.enabled && !r.evening?.enabled)) return;

  const two = (n: number) => String(n).padStart(2, '0');
  const nextAt = (hour: number, minute: number) => {
    const d = new Date(); d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
    return d.getTime();
  };
  const sched = async (id: number, hour: number, minute: number, when: 'morning' | 'evening') => {
    const voice = when === 'morning'
      ? (lang === 'ar' ? 'حان وقت أذكار الصباح.' : 'It is time for your morning adhkar.')
      : (lang === 'ar' ? 'حان وقت أذكار المساء.' : 'It is time for your evening adhkar.');
    const task = when === 'morning'
      ? (lang === 'ar' ? 'أذكار الصباح' : 'Morning Adhkar')
      : (lang === 'ar' ? 'أذكار المساء' : 'Evening Adhkar');
    try {
      await AppBlocker.scheduleAlarm({
        id, atMs: nextAt(hour, minute), task, sound: 'awakening',
        timeStr: `${two(hour)}:${two(minute)}`, days: [0, 1, 2, 3, 4, 5, 6],
        // Spoken reminder in the app language; no puzzle — a plain Dismiss. Opening
        // it deep-links to the adhkar screen (native dismiss path → openAdhkar).
        mission: 'dismiss_no_mission', snoozeEnabled: false, vibration: vibrateOn(m),
        voiceMessage: voice,
      });
    } catch { /* ignore */ }
  };
  if (r.morning?.enabled) await sched(5400001, r.morning.hour | 0, r.morning.minute | 0, 'morning');
  if (r.evening?.enabled) await sched(5400002, r.evening.hour | 0, r.evening.minute | 0, 'evening');
}

// ── Sunnah fasting reminders (evening before each recommended fast day) ──────
export function syncFastingReminders(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  return queued(() => armFasting(m, lang));
}
async function armFasting(m: MuslimState | undefined, lang: 'en' | 'ar'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const ids = [3420, 3421, 3422, 3423, 3424, 3425, 3426];
  for (const id of ids) { try { await LocalNotifications.cancel({ notifications: [{ id }] }); } catch { /* ignore */ } }
  const r = (m as any)?.fastingReminders;
  if (!r || !r.enabled) return;
  if (!(await ensureNotifPermission())) return;
  try {
    await LocalNotifications.createChannel({ id: 'qa_fasting', name: 'Fasting reminder',
      description: 'Sunnah fasting reminders', importance: 4, vibration: true });
  } catch { /* ignore */ }
  const hour = r.hour ?? 20, minute = r.minute ?? 0;
  const now = Date.now();
  const toSchedule: any[] = [];
  let slot = 0;
  for (let d = 1; d <= 7 && slot < ids.length; d++) {
    const fastDay = new Date(now + d * 24 * 3600 * 1000);
    const hint = fastingHint(fastDay);
    if (!hint || hint.reason === 'Ramadan') continue; // skip Ramadan (continuous/obvious)
    const remindAt = new Date(fastDay);
    remindAt.setDate(remindAt.getDate() - 1);
    remindAt.setHours(hour, minute, 0, 0);
    if (remindAt.getTime() <= now) continue;
    toSchedule.push({
      id: ids[slot++], title: lang === 'ar' ? '🌙 صيام سنة غداً' : '🌙 Sunnah fast tomorrow',
      body: lang === 'ar' ? `غداً ${hint.reasonAr} — يُستحب صيامه. انوِ الصيام الليلة.` : `Tomorrow is ${hint.reason} — a Sunnah fasting day. Make your intention tonight.`,
      schedule: { at: remindAt, allowWhileIdle: true },
      smallIcon: 'ic_stat_icon', largeIcon: 'ic_notif_large', iconColor: '#059B52', channelId: 'qa_fasting',
    });
  }
  if (toSchedule.length) { try { await LocalNotifications.schedule({ notifications: toSchedule }); } catch { /* ignore */ } }
}

/** Every native alarm id owned by this module — adhan (today/tomorrow), suhoor /
 *  iftar / tahajjud and the test adhan. */
export const MUSLIM_ALARM_IDS: number[] = [...AZAN_ALL_IDS, ...EXTRA_ALL_IDS, ...ADHKAR_ALARM_IDS, 5109999];
