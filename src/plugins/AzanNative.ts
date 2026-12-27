import { registerPlugin, Capacitor } from '@capacitor/core';

/**
 * Native helper for Quran & Azan (Android: AzanPlugin.java). Provides the exact
 * adhan alarm engine, the "Next Prayer" status notification, permission helpers
 * and device location. On web every method is a harmless no-op.
 */
export interface AzanNativePlugin {
  checkPermissions(): Promise<{
    overlay: boolean; batteryOptimized: boolean; notifications: boolean; dnd?: boolean;
  }>;
  openBatterySettings(): Promise<void>;
  openAppSettings(): Promise<void>;
  openLocationSettings(): Promise<void>;
  /** Whether the device Location (GPS) master switch is on (not app permission). */
  isLocationEnabled(): Promise<{ enabled: boolean }>;
  getDeviceLocation(): Promise<{ lat: number; lng: number }>;
  /** Sorted [{ label, timeStr, atMs }] for the "Next Prayer" notification + widget. */
  setPrayerSchedule(opts: { json: string }): Promise<void>;
  /** The lock screen's "I prayed" button → the prayer to open the check-in for (once). */
  consumePrayerCheckIn(): Promise<{ ymd?: string; prayer?: string }>;
  /** Native "Did you pray?" notifications: JSON [{ id, at, ymd, p, title, body, yes, no, later }]. */
  scheduleCheckIns(opts: { json: string }): Promise<void>;
  /** Answers tapped on those notifications: { json: '[{ ymd, p, status }]' }. */
  consumeCheckInAnswers(): Promise<{ json?: string }>;
  /** Google Play In-App Review card; shown: false when Play didn't display it. */
  requestReview(): Promise<{ shown: boolean }>;
  /** Opens this app's Google Play page. */
  openPlayStore(): Promise<void>;
  /** Saves the app language natively so native alarm screens match it. */
  setUiLanguage(opts: { lang: string }): Promise<void>;
  openDndSettings(): Promise<void>;
  scheduleAlarm(opts: {
    id: number; atMs: number; task?: string; sound?: string;
    futureTimes?: number[];      // later dates this slot re-arms itself for
    timeStr?: string;            // "HH:MM" — used to re-arm repeating alarms
    days?: number[];             // [0=Sun..6=Sat], empty = one-time
    mission?: string;            // e.g. 'dismiss_auto_dismiss'
    missionAutoDismissSecs?: number;
    snoozeEnabled?: boolean;
    snoozeDurationMins?: number;
    snoozeLimit?: number;
    vibration?: boolean;
    voiceMessage?: string;       // spoken by the native ring service (TTS)
  }): Promise<void>;
  /** Buzz that ignores the phone's touch-vibration setting; alarm: true buzzes like the adhan. */
  vibrate(opts: { ms: number; alarm?: boolean }): Promise<void>;
  /** Last adhans, JSON [{ task, at, status }], and why Android last closed the app. */
  getAdhanLog(): Promise<{ log: string; exitAt?: number; exitReason?: number }>;
  /** Colour behind the WebView, seen around it on phones with an old WebView. */
  setWindowColor(opts: { color: string }): Promise<void>;
  /** Adhan playback loudness (0–100), read by the native ring service.
   *  followSilent: skip the adhan while the phone is on silent / vibrate / DND. */
  setAdhanVolume(opts: { percent: number; followSilent?: boolean }): Promise<void>;
  /** Native TextToSpeech — the WebView has NO speechSynthesis, use this instead. */
  speak(opts: { text: string }): Promise<void>;
  stopSpeak(): Promise<void>;
  cancelAlarm(opts: { id: number }): Promise<void>;
  stopAlarm(opts: { id: number }): Promise<void>;
  canScheduleExactAlarms(): Promise<{ granted: boolean }>;
  requestExactAlarmPermission(): Promise<void>;
  canUseFullScreenIntent(): Promise<{ granted: boolean }>;
  requestFullScreenIntentPermission(): Promise<void>;
  openAutoStartSettings(): Promise<{ opened?: boolean }>;
  openManufacturerBatterySettings(): Promise<void>;
  requestNotificationPermission(): Promise<void>;
  getManufacturer(): Promise<{ manufacturer: string; model: string; androidVersion?: string; appVersion?: string }>;
  getAlarmDismissData(): Promise<{ ymd: string; commitmentIds: number[]; completedAlarmIds?: number[] }>;
  clearAlarmPendingTasks(): Promise<void>;
  minimizeApp(): Promise<void>;
}

const noop = async () => {};

const webFallback: AzanNativePlugin = {
  checkPermissions: async () => ({ overlay: false, batteryOptimized: true, notifications: false, dnd: false }),
  openBatterySettings: noop,
  openAppSettings: noop,
  openLocationSettings: noop,
  isLocationEnabled: async () => ({ enabled: true }),
  getDeviceLocation: async () => { throw new Error('unavailable'); },
  setPrayerSchedule: noop,
  consumePrayerCheckIn: async () => ({}),
  scheduleCheckIns: noop,
  consumeCheckInAnswers: async () => ({}),
  requestReview: async () => ({ shown: false }),
  openPlayStore: noop,
  setUiLanguage: noop,
  openDndSettings: noop,
  scheduleAlarm: noop,
  vibrate: noop,
  getAdhanLog: async () => ({ log: '[]' }),
  setWindowColor: noop,
  setAdhanVolume: noop,
  speak: noop,
  stopSpeak: noop,
  cancelAlarm: noop,
  stopAlarm: noop,
  canScheduleExactAlarms: async () => ({ granted: true }),
  requestExactAlarmPermission: noop,
  canUseFullScreenIntent: async () => ({ granted: true }),
  requestFullScreenIntentPermission: noop,
  openAutoStartSettings: async () => ({ opened: false }),
  openManufacturerBatterySettings: noop,
  requestNotificationPermission: noop,
  getManufacturer: async () => ({ manufacturer: 'web', model: 'web' }),
  getAlarmDismissData: async () => ({ ymd: '', commitmentIds: [] }),
  clearAlarmPendingTasks: noop,
  minimizeApp: noop,
};

const AzanNative: AzanNativePlugin = Capacitor.isNativePlatform()
  ? registerPlugin<AzanNativePlugin>('AzanNative')
  : webFallback;

export default AzanNative;
