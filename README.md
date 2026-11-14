# Quran & Azan

**Package:** `com.quranandazan.app` · **App name:** Quran & Azan

An offline-first Holy Qur'an reader and prayer-times / adhan app. It is built
from the Quran and Azan systems of Muslim 360, as a standalone app.

## Features

### Prayer & Azan (tab: Prayer)
- Accurate prayer times (`adhan` library): auto calculation method + madhab by
  region, high-latitude rules, per-prayer minute adjustments.
- Full adhan at prayer time through the native alarm engine (plays even when
  the app is closed). Makkah, Madinah, Al-Aqsa and Egypt adhans, plus a
  dedicated Fajr adhan. Adjustable volume, silent mode, "test adhan".
- Pre-adhan heads-up, "Did you pray?" check-ins, optional Suhoor / Iftar /
  Tahajjud alarms.
- Always-visible "Next Prayer" status-bar notification and a home-screen
  next-prayer widget.
- Survives reboots (alarms are re-armed by `BootReceiver`).

### Quran (tab: Quran)
- Quran Kareem reader: Uthmani and IndoPak scripts, colour tajweed, zoom,
  4 fonts, recitation audio and tafsir.
- Downloadable Mushaf editions (Madani, 15/16/18/21 lines, colour-coded,
  English translation, large print) with a page-flip reader.
- Khatm planner and Hifz (memorisation) tracker.

### Qibla (tab: Qibla)
- Compass to the Kaaba from your location.

## Develop

```bash
npm install
npm run dev          # local web preview
npm run lint         # type-check
npm run build        # production web bundle
npx cap sync android # copy the web bundle into the Android project
```

Open `android/` in Android Studio, or build with `cd android && ./gradlew assembleDebug`.

## Native code

`android/app/src/main/java/com/quranandazan/app/`

| Class | Purpose |
|---|---|
| `AzanPlugin` | Capacitor plugin (`AzanNative` in JS): alarms, permissions, location, prayer schedule |
| `AlarmReceiver`, `AlarmRingService`, `AlarmRingActivity`, `AlarmStopReceiver` | Plays the adhan at prayer time |
| `AlarmGuardService` | Keeps alarms reliable on aggressive OEM battery managers |
| `PrayerNotifService` | "Next Prayer" status-bar notification |
| `PrayerWidgetProvider` | Home-screen next-prayer widget |
| `PrayerCheckInReceiver` | "Did you pray?" notifications |
| `BootReceiver` | Re-arms alarms after reboot |
| `MushafPdfPlugin` | Native Mushaf page rendering |

## Release signing

Release builds read `QURANAZAN_KEYSTORE_PATH`, `QURANAZAN_STORE_PASSWORD`,
`QURANAZAN_KEY_ALIAS` and `QURANAZAN_KEY_PASSWORD` (falling back to
`android/app/quranandazan.jks`). This is a new Play listing, so create a new
upload keystore for it. CI expects it base64-encoded in the `KEYSTORE_BASE64`
repository secret.
