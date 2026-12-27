# Play Store checklist

Everything that went wrong, or nearly went wrong, shipping **Quran & Azan**
(Capacitor + Android). Work through it before the first upload of the next app
and most of these never happen again.

Each entry says **what bit us** and **what to do instead**.

---

## 1. Signing and the keystore

**Lose the upload keystore and you can never update the app again** (unless you
are enrolled in Play App Signing and ask Google to reset the upload key, which
takes days). Back the `.jks` up somewhere outside the repo, today.

| Mistake | Do instead |
|---|---|
| Keystore passwords written into `android/app/build.gradle` | Read them from env vars (CI secrets) or a gitignored `keystore.properties`. Never in a tracked file. |
| `.jks` committed | Keep it out of git. In CI, store it as a base64 secret and decode it to a file during the build. |
| v2-only signature | Turn on v1 + v2 + v3. AGP disables v1 when `minSdk >= 24`, and some devices then refuse a sideloaded APK with *"package appears to be invalid"*. |
| Debug APK uses the same `applicationId` as the published app | Give debug builds `applicationIdSuffix ".debug"`. Sideloading a debug build whose id matches a Play-registered app is the usual cause of *"package invalid"*. Signing debug with the release key too lets it install over a store copy. |

```gradle
def signingValue = { String envName, String propName ->
    def v = System.getenv(envName)
    (v != null && !v.isEmpty()) ? v : ksProps.getProperty(propName)
}
```

## 2. Versions

- **`versionCode` must strictly increase on every upload.** Play rejects a code
  it has seen before, even for a different track. It is an integer, not the
  version name.
- `versionName` ("1.0.2") is cosmetic — users see it, Play doesn't police it.
- Keep a note of which codes were burned. This app used 2 and 4 for v1.0, so
  v1.0.2 had to be 5.

## 3. targetSdk 35+ — edge-to-edge

Play flags these on the release page, and they are easy to get wrong because
the old code still compiles.

- **Deprecated:** `Window.setStatusBarColor()`, `Window.setNavigationBarColor()`,
  and the theme attributes `android:statusBarColor` / `android:navigationBarColor`.
  On API 35 they do nothing; Play warns *"uses deprecated APIs or parameters for
  edge-to-edge"*.
- **Do instead:** one call per activity, before `super.onCreate()`:

```java
EdgeToEdge.enable(this,
    SystemBarStyle.dark(Color.TRANSPARENT),
    SystemBarStyle.dark(Color.TRANSPARENT));
```

  Needs `androidx.activity:activity:1.8.0+` — pin it explicitly rather than
  relying on what AppCompat drags in.
- **Then actually handle the insets**, or the content sits under the status bar:
  - Native views: `ViewCompat.setOnApplyWindowInsetsListener`, padding by
    `systemBars() | displayCutout() | ime()`.
  - WebView (Capacitor): `viewport-fit=cover` in the viewport meta tag, and pad
    with `env(safe-area-inset-*)` / Capacitor's `--safe-area-inset-*`. Define
    your own `--sa-t/r/b/l` wrappers once and use those everywhere.
  - Capacitor 8: set `plugins.SystemBars.initialViewportFitValueHint: 'cover'`
    so the layout doesn't jump at startup.
- Below API 35, `EdgeToEdge.enable()` also handles the transparency, so you no
  longer need per-version window code at all. Keep only
  `LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES` for API 28–34 if you want to draw
  into a landscape notch.

## 4. Permissions that need a Play declaration

Every one of these makes you fill in a form, and a wrong answer can hold the
release for days. Only ask for what the app genuinely needs.

| Permission | What Play wants |
|---|---|
| `USE_EXACT_ALARM` | Only for alarm-clock, timer and calendar apps. The app's core purpose must be the alarm. Otherwise use `SCHEDULE_EXACT_ALARM` and send the user to the system setting. |
| `SCHEDULE_EXACT_ALARM` | An "Exact alarm" declaration explaining why inexact alarms won't do. |
| `USE_FULL_SCREEN_INTENT` | Android 14+ grants this only to calling and alarm apps; others must justify it or the notification degrades to a heads-up. |
| `SYSTEM_ALERT_WINDOW` | Justification; avoid if you can draw inside your own activity. |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Restricted by policy — needs a real reason (ours: alarms must fire on OEMs that freeze background apps). |
| `POST_NOTIFICATIONS` | Must be requested at runtime on Android 13+, and the app has to work if refused. |
| `ACCESS_BACKGROUND_LOCATION` | Triggers a long manual review. We avoided it entirely — foreground location only. |
| Foreground services | Declare a `foregroundServiceType` per service (`mediaPlayback`, `specialUse`, …). `specialUse` needs a justification property in the manifest **and** in the Console. |

## 5. Store listing — have these ready before you upload

- **Privacy policy at a public URL.** Mandatory, even for an app with no
  accounts. A page inside the app is not enough. Write it early; a Markdown file
  in `docs/` published to GitHub Pages is enough.
- **Data safety form must match reality.** List every endpoint the app contacts,
  including geocoding and content CDNs. Ours sends approximate coordinates to a
  geocoder and downloads audio from third-party hosts — all of that is declared.
- **Content rating questionnaire**, target audience, ads declaration.
- **Release notes** per language, max 500 characters, in language tags:

```
<en-US>
What changed, in short bullets.
</en-US>
```

  Only use tags for languages your listing actually has, or Play rejects them.
- Screenshots: phone plus 7" and 10" tablet if you declare tablet support.

## 6. Build the bundle right

- Upload an **`.aab`**, not an APK.
- **R8:** use `proguard-android-optimize.txt`, not `proguard-android.txt`. The
  plain file contains `-dontoptimize`, which leaves Play reporting
  *"DEX code optimization: Low"*.
- Keep rules that preserve your own native package, Capacitor, and every
  `@CapacitorPlugin` / `@PluginMethod` member, or the JS bridge breaks in release
  only — a bug you will not see in debug.
- **`shrinkResources` can silently corrupt resources.** It re-serialises the
  resource string pool and dropped a supplementary-plane emoji (U+1F54C 🕌) out
  of our launcher label. Code shrinking stayed on; resource shrinking is off.
- The R8 mapping is embedded in the AAB automatically — no separate upload.
- Test a release build, not just debug. Obfuscation, the different signing key
  and resource shrinking only apply there.

- **Check every Capacitor plugin is really in the app.** `android/settings.gradle`
  must `apply from: 'capacitor.settings.gradle'` and `android/app/build.gradle` must
  `apply from: 'capacitor.build.gradle'`. Without them the build still succeeds, but
  the plugins are missing: location never worked in Quran & Azan up to 1.0.2, whatever
  permission the user gave.

## 7. Uploading

- **"You uploaded a file that is not a well-formed zip archive"** usually means a
  broken download, not a broken build. Ours came from downloading the `.aab` on
  a phone over a weak connection. Check the byte size and SHA-256 against the
  build output, and upload from a desktop.
- Push to **internal testing** first. The AAB is identical; only the track differs.
- New *personal* developer accounts need 12 testers running a closed test for
  14 days before production is unlocked. Start that clock early — it is not
  something you can rush at launch.

## 8. CI

- A failing `npm audit` step blocks the build. Keep dependencies clean, or the
  release is held up by something unrelated to the app.
- Trigger release builds from a dedicated workflow (manual dispatch, or a
  marker file) so ordinary commits don't burn build minutes.
- Read `versionName` / `versionCode` out of `build.gradle` in the workflow
  rather than retyping them, and name the artifact after them.
- Have CI verify the signature of what it produced (`jarsigner -verify`,
  `keytool -printcert -jarfile`) — it catches an unsigned bundle before Play does.

## 9. Things only a real device shows

Nothing below is visible in a browser or an emulator screenshot. Budget a pass
on a real phone before every release:

- Status-bar and navigation-bar icon contrast in every theme.
- Alarms and notifications actually firing after the app has been closed for
  days, and after a reboot.
- OEM battery managers (Xiaomi, Transsion, Samsung) deferring or killing alarms.
- Full-screen intents over the lock screen.
- Landscape and tablet layouts.
