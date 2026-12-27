// Prayer/adhan reminders via @capacitor/local-notifications — a single
// cross-platform API that schedules real OS notifications on both Android and
// iOS. We deliberately use this instead of the Android-only native alarm engine
// so the Muslim tab works on iOS with zero extra native code.
import { LocalNotifications } from '@capacitor/local-notifications';
import { Capacitor } from '@capacitor/core';
import type { MuslimState } from '../types';
import { computeDay, REMINDER_PRAYERS, PRAYER_LABELS } from './prayer';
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
  const locale = lang === 'ar' ? 'ar' : 'en-US';
  const entries: { label: string; timeStr: string; atMs: number }[] = [];
  // Write a 7-day window (not just today+tomorrow) so the persistent "Next Prayer"
  // status-bar notification always has an upcoming prayer to show even if the app
  // isn't opened for several days.
  for (let dayOffset = 0; dayOffset <= 6; dayOffset++) {
    const day = computeDay(m, new Date(Date.now() + dayOffset * 24 * 3600 * 1000));
    if (!day) continue;
    for (const key of REMINDER_PRAYERS) {
      const at = day.times[key];
      entries.push({
        label: PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en'],
        timeStr: at.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }),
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
// How many days ahead the native adhan/night alarms are booked. A week means the
// adhan keeps playing even if the app isn't opened for days (each open re-books).
export const ALARM_DAYS = 7;
const DAY_OFFSETS = Array.from({ length: ALARM_DAYS }, (_, d) => d);
// id = base + day*10 (day 0..6) -> 5100001..5100065, inside the 5100000-5110000 adhan band.
export const AZAN_ALL_IDS: number[] = REMINDER_PRAYERS.flatMap(k => DAY_OFFSETS.map(d => AZAN_BASE[k] + d * 10));

export interface AzanAlarm { id: number; atMs: number; prayer: string; sound: string }

/** The adhan alarms to book from `now`: every enabled prayer for the next
 *  ALARM_DAYS days that hasn't passed yet. Pure, so it can be tested. */
export function azanAlarmPlan(m: MuslimState | undefined, now = Date.now()): AzanAlarm[] {
  if (!m?.coords) return [];
  const toneId = adhanToneOf(m);
  if (toneId === 'silent') return [];
  const VALID = new Set(['azan_makkah', 'azan_madinah', 'azan_aqsa', 'azan_egypt']);
  const toneSound = VALID.has(toneId) ? toneId : 'azan_makkah';
  const out: AzanAlarm[] = [];
  for (const dayOffset of DAY_OFFSETS) {
    const day = computeDay(m, new Date(now + dayOffset * 24 * 3600 * 1000));
    if (!day) continue;
    for (const key of REMINDER_PRAYERS) {
      // Only prayers whose reminder is on — the same rule the settings UI shows.
      if (!prayerReminderOn(m, key)) continue;
      const at = day.times[key];
      if (at.getTime() <= now) continue; // already passed
      out.push({ id: AZAN_BASE[key] + dayOffset * 10, atMs: at.getTime(), prayer: key, sound: key === 'fajr' ? 'azan_fajr' : toneSound });
    }
  }
  return out;
}

/**
 * Schedule (or clear) a real lock-screen adhan alarm at each enabled prayer
 * time. Uses the native alarm engine — the same OEM-resistant path the app's
 * wake alarms use — so the adhan actually plays at prayer time even when the
 * app is closed. Fajr always uses the dedicated Fajr adhan (with the Tathwīb);
 * the other prayers use the user's chosen tone. Adhan tones play once (the
 * native ring service detects the "azan" prefix) and the alarm auto-dismisses.
 */
export function syncAzanAlarms(m: MuslimState | undefined, _lang: 'en' | 'ar' = 'en'): Promise<void> {
  return queued(() => armAzan(m));
}

// Syncs overlap (launch + screen mount + each toggle). Run one at a time, or an
// older run still arming re-adds an alarm the newer one just cancelled.
let alarmQueue: Promise<void> = Promise.resolve();
function queued(job: () => Promise<void>): Promise<void> {
  alarmQueue = alarmQueue.then(job, job);
  return alarmQueue;
}

async function armAzan(m: MuslimState | undefined): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  // Always clear the previous set first so toggling off / changing tone sticks.
  for (const id of AZAN_ALL_IDS) {
    try { await AppBlocker.cancelAlarm({ id }); } catch { /* ignore */ }
  }
  if (!m?.coords) return;

  // Driven by the prayer toggles + the chosen adhan tone (the same the sheet
  // sets). 'silent' -> no audible native adhan (a soundless tray notification is
  // scheduled by syncPrayerReminders instead). Fajr uses its dedicated adhan.
  for (const a of azanAlarmPlan(m)) {
    try {
      await AppBlocker.scheduleAlarm({
        id: a.id,
        atMs: a.atMs,
        task: `${PRAYER_LABELS[a.prayer as keyof typeof PRAYER_LABELS].en} Adhan`,
        sound: a.sound,
        days: [],                      // one-shot; the week is re-booked on every app open
        mission: 'dismiss_auto_dismiss',
        missionAutoDismissSecs: 300,
        snoozeEnabled: false,
        vibration: true,
      });
    } catch { /* ignore individual failures */ }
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
      vibration: true,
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
const CH_VER = 'v4';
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
export function adhanChannelId(tone: string, isFajr: boolean): string {
  if (tone === 'silent') return CH_PREFIX + 'silent';
  if (isFajr) return CH_PREFIX + 'fajr';
  return CH_PREFIX + (ADHAN_SOUND[tone] ? tone : 'azan_makkah');
}

async function ensurePrayerChannel(): Promise<void> {
  const mk = async (id: string, name: string, sound?: string) => {
    try {
      await LocalNotifications.createChannel({
        id, name,
        description: 'Adhan reminder at prayer time',
        importance: 5,
        ...(sound ? { sound } : {}),
        visibility: 1,
        vibration: true,
      });
    } catch { /* Channel already exists or platform doesn't support it */ }
  };
  // The audible adhan is delivered by the native alarm engine (syncAzanAlarms),
  // which plays the recitation from public/sounds — NOT by a notification-channel
  // sound. So we no longer create per-tone channels that each embed the adhan in
  // res/raw (that removes a ~14 MB duplicate of every recitation). Only the
  // soundless 'silent' channel is needed here.
  await mk(CH_PREFIX + 'silent', 'Prayer (silent)'); // no custom sound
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
  syncExtraPrayerAlarms(m).catch(() => {});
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
    const dayDate = new Date(now + dayOffset * 24 * 3600 * 1000);
    const day = computeDay(m, dayDate);
    if (!day) continue;
    const ymd = todayYmd(dayDate); // day the check-in should log against
    for (const key of REMINDER_PRAYERS) {
      if (!prayerReminderOn(m, key)) continue;
      const at = day.times[key];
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
          channelId: adhanChannelId('silent', isFajr),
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
 * Android only: hand today's and tomorrow's "Did you pray …?" check-ins to the
 * native scheduler (45 min after each prayer). Prayers already answered are
 * skipped, so call again whenever salahLog / salahMissed change.
 */
export async function syncCheckIns(m: MuslimState | undefined, lang: 'en' | 'ar' = 'en'): Promise<void> {
  if (Capacitor.getPlatform() !== 'android' || !m?.coords) return;
  const ar = lang === 'ar';
  const now = Date.now();
  const items: any[] = [];
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const dayDate = new Date(now + dayOffset * 24 * 3600 * 1000);
    const day = computeDay(m, dayDate);
    if (!day) continue;
    const ymd = todayYmd(dayDate);
    for (const key of REMINDER_PRAYERS) {
      if (!prayerReminderOn(m, key)) continue;
      const k = key as 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
      if (m.salahLog?.[ymd]?.[k] || m.salahMissed?.[ymd]?.[k]) continue;
      const at = day.times[key].getTime() + CHECKIN_DELAY_MS;
      if (at <= now) continue;
      const name = PRAYER_LABELS[key][ar ? 'ar' : 'en'];
      items.push({
        id: CHECKIN_IDS[key] + dayOffset * 10, at, ymd, p: key,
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
const EXTRA_OFFSETS = Array.from({ length: ALARM_DAYS + 1 }, (_, i) => i - 1);
const extraId = (key: string, dayOffset: number) => EXTRA_BASE[key] + (dayOffset + 1) * 10;
export const EXTRA_ALL_IDS: number[] = Object.keys(EXTRA_BASE).flatMap(k => EXTRA_OFFSETS.map(d => extraId(k, d)));
export function syncExtraPrayerAlarms(m: MuslimState | undefined): Promise<void> {
  return queued(() => armExtra(m));
}
async function armExtra(m: MuslimState | undefined): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  for (const id of EXTRA_ALL_IDS) { try { await AppBlocker.cancelAlarm({ id }); } catch { /* ignore */ } }
  const ex = (m as any)?.extraAlarms;
  if (!m?.coords || !ex) return;
  const now = Date.now();
  const SND: Record<string, string> = { suhoor: 'awakening', iftar: 'uplifting', tahajjud: 'awakening' };
  const LABEL: Record<string, string> = { suhoor: 'Suhoor ends', iftar: 'Iftar time', tahajjud: 'Tahajjud' };
  for (const dayOffset of EXTRA_OFFSETS) {
    const day = computeDay(m, new Date(now + dayOffset * 24 * 3600 * 1000));
    if (!day) continue;
    const times: Record<string, Date> = { suhoor: day.suhoorEnds, iftar: day.iftar, tahajjud: day.lastThird };
    for (const key of ['suhoor', 'iftar', 'tahajjud'] as const) {
      if (!ex[key]) continue;
      const at = times[key];
      if (!at || at.getTime() <= now) continue;
      try {
        await AppBlocker.scheduleAlarm({
          id: extraId(key, dayOffset),
          atMs: at.getTime(),
          task: LABEL[key],
          sound: SND[key],
          days: [],
          mission: 'dismiss_no_mission',
          snoozeEnabled: true,
          snoozeDurationMins: 5,
          vibration: true,
        });
      } catch { /* ignore */ }
    }
  }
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
  for (const id of ADHKAR_ALARM_IDS) { try { await AppBlocker.cancelAlarm({ id }); } catch { /* ignore */ } }
  const r = (m as any)?.adhkarReminders;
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
        mission: 'dismiss_no_mission', snoozeEnabled: false, vibration: true,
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
