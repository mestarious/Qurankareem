import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useBackHandler } from '../hooks/useBackHandler';
import { createPortal } from 'react-dom';
import { AppState } from '../types';
import type { MuslimState } from '../types';
import { Capacitor } from '@capacitor/core';
import { syncPrayerReminders, testAdhanNow, syncExtraPrayerAlarms, prayerReminderOn } from './reminders';
import { getPrayed, setPrayed, todayYmd } from './prayerLog';
import { getCurrentCoords, LocationError } from './location';
import AppBlocker from '../plugins/AzanNative';
import {
  fmtTime, PRAYER_LABELS, PRAYER_ORDER, REMINDER_PRAYERS,
  withNewCoords, computeDay, type PrayerKey,
} from './prayer';
import { startAlarmChime, stopAlarmChime } from '../utils/audio';
import { safePad } from '../utils/safeArea';

const GREEN = 'rgb(var(--acc))';

const PRAYER_ICONS: Record<PrayerKey, string> = {
  fajr: '🌙', sunrise: '🌅', dhuhr: '☀️', asr: '🌤️', maghrib: '🌆', isha: '🌃',
};

const ADHAN_TONES: { id: string; name: string; country: string; flag: string }[] = [
  { id: 'azan_makkah',  name: 'Athan (Makkah)',   country: 'Saudi Arabia', flag: '🇸🇦' },
  { id: 'azan_madinah', name: 'Athan (Madinah)',  country: 'Saudi Arabia', flag: '🇸🇦' },
  { id: 'azan_aqsa',    name: 'Athan (Al-Aqsa)',  country: 'Palestine',    flag: '🇵🇸' },
  { id: 'azan_egypt',   name: 'Athan (Egypt)',     country: 'Egypt',        flag: '🇪🇬' },
];

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  // The Profile hero already shows a Set-location prompt, so the duplicate
  // nudge under the prayer strip is suppressed there.
  hideNoLocationNudge?: boolean;
}

export const PrayerTimesList: React.FC<Props> = ({ state, onChangeState, lang, hideNoLocationNudge }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const todayKey = todayYmd();

  const [notifSheetPrayer, setNotifSheetPrayer] = useState<PrayerKey | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [cityOpen, setCityOpen] = useState(false);
  useBackHandler(notifSheetPrayer !== null || cityOpen, () => { setNotifSheetPrayer(null); setCityOpen(false); });
  // Opened from the 🔍 next to the location chip in the Profile hero.
  useEffect(() => {
    const open = () => setCityOpen(true);
    const gps = () => { grantLocation().catch(() => {}); };
    window.addEventListener('m360:openCitySearch', open);
    window.addEventListener('m360:useGPS', gps);
    return () => { window.removeEventListener('m360:openCitySearch', open); window.removeEventListener('m360:useGPS', gps); };
  }, []);
  const [checkedPrayers, setCheckedPrayers] = useState<Set<PrayerKey>>(() => {
    try {
      const saved = localStorage.getItem(`m360_prayed_${todayKey}`);
      return new Set(JSON.parse(saved || '[]') as PrayerKey[]);
    } catch { return new Set<PrayerKey>(); }
  });
  const [, setTick] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    timerRef.current = setInterval(() => setTick((v) => v + 1), 30000);
    return () => { if (timerRef.current !== null) clearInterval(timerRef.current); };
  }, []);

  const togglePrayerCheck = (key: PrayerKey) => {
    // Route through the shared store so it emits 'm360:prayed' and stays in
    // sync with the Profile tile and the notification check-in handler.
    setPrayed(todayKey, key, !checkedPrayers.has(key));
  };

  // Refresh the checkboxes whenever the prayed-store changes — e.g. a Yes/No
  // tap on the "did you pray?" notification, or a toggle elsewhere.
  useEffect(() => {
    const refresh = () => {
      setCheckedPrayers(new Set(getPrayed(todayKey) as PrayerKey[]));
    };
    refresh();
    window.addEventListener('m360:prayed', refresh);
    return () => window.removeEventListener('m360:prayed', refresh);
  }, [todayKey]);

  // Returns true on a successful fix so callers (e.g. the city-search sheet's
  // "Use GPS instead" button) can show progress and close only when it worked.
  const grantLocation = async (): Promise<boolean> => {
    setLocBusy(true);
    try {
      const c = await getCurrentCoords();
      const next = withNewCoords(state.muslim, c.lat, c.lng);
      onChangeState({ muslim: next });
      syncPrayerReminders(next, lang).catch(() => {});
      return true;
    } catch (e: any) {
      if (Capacitor.isNativePlatform()) {
        const reason = e instanceof LocationError ? e.reason : 'unknown';
        if (reason === 'denied') AppBlocker.openAppSettings().catch(() => {});
        else AppBlocker.openLocationSettings().catch(() => {});
      }
      return false;
    } finally {
      setLocBusy(false);
    }
  };

  // Set location from a searched city (works without GPS). Prayer times still
  // compute fully offline once coordinates are saved.
  const pickCity = (lat: number, lng: number, tz?: string, place?: string) => {
    const next = withNewCoords(state.muslim, lat, lng, tz, place);
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
    setCityOpen(false);
  };

  const now = new Date();
  const todayPrayers = computeDay(state.muslim, now);

  // Order the strip so the next upcoming prayer sits first; already-passed
  // prayers wrap to the end. Recomputed on each tick, so it advances with time.
  const DAY_MS = 86400000;
  const nowMs = now.getTime();
  const orderedKeys = todayPrayers
    ? [...PRAYER_ORDER].sort((a, b) => {
        const da = (((todayPrayers.times[a].getTime() - nowMs) % DAY_MS) + DAY_MS) % DAY_MS;
        const db = (((todayPrayers.times[b].getTime() - nowMs) % DAY_MS) + DAY_MS) % DAY_MS;
        return da - db;
      })
    : [...PRAYER_ORDER];
  const nextKey = todayPrayers ? orderedKeys[0] : null;

  // FLIP: when the order changes, slide each card from its old slot to the new
  // one so the reorder is a smooth motion instead of a jump.
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevLeft = useRef<Record<string, number>>({});
  useLayoutEffect(() => {
    Object.entries(cardRefs.current).forEach(([key, el]) => {
      if (!el) return;
      const left = el.offsetLeft;
      const prev = prevLeft.current[key];
      if (prev !== undefined && prev !== left) {
        el.style.transition = 'none';
        el.style.transform = `translateX(${prev - left}px)`;
        requestAnimationFrame(() => {
          el.style.transition = 'transform 500ms cubic-bezier(.22,.61,.36,1)';
          el.style.transform = '';
        });
      }
      prevLeft.current[key] = left;
    });
  });

  return (
    <div>
      {/* ─── PRAYER TIMES — horizontal strip ─── */}
      <div style={{ fontSize: 12, fontWeight: 900, textTransform: 'uppercase', letterSpacing: '.08em',
        color: 'rgba(var(--fg),.6)', marginBottom: 8 }}>
        {A('أوقات الصلاة', 'Prayer Times')}
      </div>
      <div style={{ display: 'flex', gap: 9, overflowX: 'auto', paddingBottom: 4,
        WebkitOverflowScrolling: 'touch' }}
        className="no-scrollbar">
        {orderedKeys.map((key) => {
          const pTime = todayPrayers?.times[key];
          const isNext = key === nextKey;
          const isReminder = (REMINDER_PRAYERS as readonly string[]).includes(key);
          const isChecked = checkedPrayers.has(key);
          const canCheck = key !== 'sunrise';
          // Same source of truth as the scheduler, so the bell can't say 🔕 while
          // the adhan is armed (only rendered for REMINDER_PRAYERS, not sunrise).
          const prayerOn = prayerReminderOn(state.muslim, key);
          return (
            <div key={key} ref={(el) => { cardRefs.current[key] = el; }} style={{
              flex: '0 0 auto', width: 78, borderRadius: 18, padding: '12px 6px 10px',
              textAlign: 'center',
              background: isNext ? `rgba(var(--acc),0.1)` : 'rgb(var(--card))',
              border: `1px solid ${isNext ? 'rgba(var(--acc),0.33)' : 'rgba(var(--fg),0.07)'}`,
            }}>
              {/* Icon */}
              <div style={{ fontSize: 21 }}>{PRAYER_ICONS[key]}</div>
              {/* Name */}
              <div style={{ fontSize: 12, fontWeight: 700, marginTop: 6,
                color: isNext ? 'rgb(var(--fg))' : 'rgba(var(--fg),0.85)' }}>
                {PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en']}
              </div>
              {/* Time */}
              <div style={{ fontSize: 12, fontWeight: 800, marginTop: 3,
                color: isNext ? 'rgb(var(--acc2))' : 'rgba(var(--fg),0.75)' }}>
                {pTime ? fmtTime(pTime, lang === 'ar' ? 'ar' : 'en', state.muslim?.coords?.tz) : '—'}
              </div>
              {isNext && (
                <div style={{ fontSize: 12, fontWeight: 800, color: 'rgb(var(--acc2))',
                  textTransform: 'uppercase', letterSpacing: .5, marginTop: 2 }}>
                  {A('التالي', 'next')}
                </div>
              )}
              {/* Bell + checkbox footer */}
              {isReminder ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
                  marginTop: 9, paddingTop: 8, borderTop: '1px solid rgba(var(--fg),0.08)' }}>
                  <button
                    onClick={() => setNotifSheetPrayer(key)}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
                      width: 26, height: 22, borderRadius: 7, cursor: 'pointer', padding: 0,
                      fontSize: 12, lineHeight: 1,
                      background: prayerOn ? 'rgba(var(--gold),0.18)' : 'rgba(var(--fg),0.06)',
                      border: `1px solid ${prayerOn ? 'rgba(var(--gold),0.55)' : 'rgba(var(--fg),0.16)'}` }}
                    aria-label={`${PRAYER_LABELS[key].en} notification settings`}
                  >
                    {prayerOn ? '🔔' : '🔕'}
                  </button>
                  {canCheck && (
                    <button
                      onClick={() => togglePrayerCheck(key)}
                      style={{ width: 19, height: 19, borderRadius: 6, padding: 0, cursor: 'pointer',
                        border: `2px solid ${isChecked ? GREEN : 'rgba(var(--fg),0.25)'}`,
                        background: isChecked ? GREEN : 'transparent',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        color: '#fff', fontSize: 12, fontWeight: 900 }}>
                      {isChecked ? '✓' : ''}
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ marginTop: 9, paddingTop: 8, borderTop: '1px solid rgba(var(--fg),0.08)',
                  height: 19, visibility: 'hidden' }} />
              )}
            </div>
          );
        })}
      </div>

      {/* No-location nudge (compact, below prayer list) */}
      {!state.muslim?.coords && !hideNoLocationNudge && (
        <div style={{ margin: '0 0 10px', border: '1px dashed rgba(var(--fg),0.10)',
          borderRadius: 14, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 22, flexShrink: 0 }}>📍</span>
          <div style={{ flex: 1 }}>
            <div style={{ color: 'rgba(var(--fg),0.70)', fontWeight: 800, fontSize: 12 }}>
              {A('مكانك غير محدد', 'Location not set')}
            </div>
            <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, fontWeight: 600, marginTop: 2 }}>
              {A('حدّد موقعك للمواقيت الدقيقة', 'Set your location for accurate times')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              onClick={() => setCityOpen(true)}
              style={{ background: 'rgba(var(--fg),0.08)', border: '1px solid rgba(var(--fg),0.15)',
                borderRadius: 10, color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 12, padding: '7px 12px', cursor: 'pointer' }}>
              🔍 {A('مدينة', 'City')}
            </button>
            <button
              onClick={grantLocation}
              disabled={locBusy}
              style={{ background: GREEN, border: 'none', borderRadius: 10, color: '#fff',
                fontWeight: 900, fontSize: 12, padding: '7px 12px', cursor: 'pointer',
                opacity: locBusy ? 0.6 : 1 }}>
              {locBusy ? A('...', '…') : `📍 ${A('GPS', 'GPS')}`}
            </button>
          </div>
        </div>
      )}

      {/* ─── CITY SEARCH SHEET ─── */}
      {cityOpen && (
        // Portal to <body> so the sheet sits above the bottom tab bar.
        createPortal(
          <CitySearchSheet lang={lang} onPick={pickCity} onUseGps={grantLocation} onClose={() => setCityOpen(false)} />,
          document.body)
      )}

      {/* ─── PER-PRAYER NOTIFICATION SHEET ─── */}
      {notifSheetPrayer && (
        <PrayerNotifSheet
          prayerKey={notifSheetPrayer}
          lang={lang}
          muslim={state.muslim}
          onChangeMuslim={(patch) => onChangeState({ muslim: { ...(state.muslim || {}), ...patch } })}
          onClose={() => setNotifSheetPrayer(null)}
        />
      )}
    </div>
  );
};

// ── Per-prayer notification bottom sheet ─────────────────────────────────────
interface PrayerNotifSheetProps {
  prayerKey: PrayerKey;
  lang: 'en' | 'ar';
  muslim: MuslimState | undefined;
  onChangeMuslim: (patch: Partial<MuslimState>) => void;
  onClose: () => void;
}

const Toggle: React.FC<{ on: boolean; onChange: () => void }> = ({ on, onChange }) => (
  <button
    onClick={onChange}
    style={{
      width: 46, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
      background: on ? GREEN : 'rgba(var(--fg),0.15)', position: 'relative',
      flexShrink: 0, transition: 'background 0.2s', padding: 0,
    }}
  >
    <span style={{
      position: 'absolute', top: 3, left: on ? 23 : 3, width: 20, height: 20,
      borderRadius: '50%', background: '#fff', transition: 'left 0.2s',
    }} />
  </button>
);

// Shared "grouped list" styles so the sheet reads as connected sections
// instead of scattered floating cards.
const SECTION_LABEL: React.CSSProperties = {
  color: 'rgba(var(--fg),0.6)', fontSize: 12, fontWeight: 800,
  textTransform: 'uppercase', letterSpacing: '.06em', margin: '16px 4px 8px',
};
const GROUP_CARD: React.CSSProperties = {
  background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.07)',
  borderRadius: 14, overflow: 'hidden',
};

export const PrayerNotifSheet: React.FC<PrayerNotifSheetProps> = ({ prayerKey, lang, muslim, onChangeMuslim, onClose }) => {
  const A = (ar: string, en: string) => lang === 'ar' ? ar : en;
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [testMsg, setTestMsg] = useState('');
  const [health, setHealth] = useState<{ notif: boolean; battery: boolean } | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const azan = muslim?.azanAlarm || { enabled: false, mode: 'azan' as const, tone: 'azan_makkah', prayers: {} };
  // Which adhan the prayer NOTIFICATION plays (default = Makkah, so the adhan
  // sounds by default). 'silent' = a soundless notification.
  const adhanTone = (muslim as any)?.adhanTone || 'azan_makkah';
  const isSilent = adhanTone === 'silent';
  const currentTone = isSilent ? '' : adhanTone;
  const vibrate = (azan as any).vibrate !== false; // default true

  const normAzan = () => ({
    enabled: azan.enabled,
    mode: azan.mode || ('azan' as const),
    tone: azan.tone || 'azan_makkah',
    prayers: azan.prayers || {},
    ...((azan as any).vibrate !== undefined ? { vibrate: (azan as any).vibrate } : {}),
  });

  const prayerOn = (key: PrayerKey) => prayerReminderOn(muslim, key);

  // Toggle one prayer's notification on/off, then reschedule so it takes effect.
  const setPrayerOn = (key: PrayerKey, on: boolean) => {
    const reminders = { ...(muslim?.reminders || {}), [key]: on };
    onChangeMuslim({ reminders, azanAlarm: { ...normAzan(), prayers: { ...(azan.prayers || {}), [key]: on } } as any });
    syncPrayerReminders({ ...(muslim || {}), reminders } as any, lang).catch(() => {});
  };

  // Remember the last chosen adhan so toggling Silent OFF restores it.
  const [lastTone, setLastTone] = useState<string>(adhanTone !== 'silent' ? adhanTone : 'azan_makkah');
  // Sound Settings pick the notification adhan; reschedule so the new sound/channel applies.
  const applyTone = (t: string) => {
    onChangeMuslim({ adhanTone: t } as any);
    syncPrayerReminders({ ...(muslim || {}), adhanTone: t } as any, lang).catch(() => {});
  };
  const toggleSilent = () => applyTone(isSilent ? (lastTone || 'azan_makkah') : 'silent');
  const selectTone = (id: string) => { setLastTone(id); applyTone(id); };
  const setVibrate = (v: boolean) => onChangeMuslim({ azanAlarm: { ...normAzan(), vibrate: v } as any });

  // Adhan playback loudness (0–100). Persisted to state + pushed to the native
  // player so real prayer-time adhans use it too.
  const adhanVolume = Math.round((muslim as any)?.adhanVolume ?? 70);
  const setAdhanVol = (v: number) => {
    const pct = Math.max(0, Math.min(100, Math.round(v)));
    onChangeMuslim({ adhanVolume: pct } as any);
    AppBlocker.setAdhanVolume({ percent: pct, followSilent }).catch(() => {});
  };
  // Off by default: the adhan plays even on silent. On: a phone on silent,
  // vibrate or Do Not Disturb skips the adhan.
  const followSilent = (muslim as any)?.adhanFollowSilent === true;
  const setFollowSilent = (on: boolean) => {
    onChangeMuslim({ adhanFollowSilent: on } as any);
    AppBlocker.setAdhanVolume({ percent: adhanVolume, followSilent: on }).catch(() => {});
  };
  // Pre-adhan heads-up minutes (0 = off).
  const preAdhanMins = Number((muslim as any)?.preAdhanMins) || 0;
  const setPreAdhan = (n: number) => {
    onChangeMuslim({ preAdhanMins: n } as any);
    syncPrayerReminders({ ...(muslim || {}), preAdhanMins: n } as any, lang).catch(() => {});
  };
  // Night / Ramadan alarms.
  const extra = (muslim as any)?.extraAlarms || {};
  const setExtra = (key: 'suhoor' | 'iftar' | 'tahajjud', on: boolean) => {
    const next = { ...extra, [key]: on };
    onChangeMuslim({ extraAlarms: next } as any);
    syncExtraPrayerAlarms({ ...(muslim || {}), extraAlarms: next } as any).catch(() => {});
  };
  // Adhan reliability: open the OEM battery/autostart settings that block alarms.
  const openReliability = () => {
    AppBlocker.openManufacturerBatterySettings().catch(() => {});
    setTimeout(() => { AppBlocker.openAutoStartSettings().catch(() => {}); }, 400);
    // Re-check when the user comes back from the settings screen.
    setTimeout(() => refreshHealth(), 1500);
  };

  const stopPreview = () => {
    stopAlarmChime();
    if (previewTimer.current) { clearTimeout(previewTimer.current); previewTimer.current = null; }
    setPreviewId(null);
  };

  const playPreview = (id: string) => {
    if (previewId === id) { stopPreview(); return; }
    stopPreview();
    startAlarmChime(id);
    setPreviewId(id);
    previewTimer.current = setTimeout(stopPreview, 15000);
  };

  useEffect(() => () => { stopAlarmChime(); }, []);

  // Live adhan-reliability check: notifications allowed + battery not restricted.
  const refreshHealth = () => {
    AppBlocker.checkPermissions()
      .then((p: any) => setHealth({ notif: !!p.notifications, battery: !p.batteryOptimized }))
      .catch(() => {});
  };
  useEffect(() => { refreshHealth(); }, []);

  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column',
        justifyContent: 'center', padding: safePad(16), background: 'rgba(0,0,0,0.65)' }}
      onClick={(e) => { if (e.target === e.currentTarget) { stopPreview(); onClose(); } }}
    >
      <div style={{ background: 'rgb(var(--panel))', borderRadius: 20,
        maxHeight: '88vh', width: '100%', maxWidth: 560, marginInline: 'auto', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        {/* Handle */}
        <div style={{ width: 36, height: 4, borderRadius: 9999, background: 'rgba(var(--fg),0.15)',
          margin: '12px auto 0', flexShrink: 0 }} />

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px',
          borderBottom: '1px solid rgba(var(--fg),0.08)', flexShrink: 0 }}>
          <span style={{ fontSize: 18, marginRight: 8 }}>🔔</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 16, flex: 1 }}>
            {A('إشعارات الصلاة', 'Prayer Notifications')}
          </span>
          <button
            onClick={() => { stopPreview(); onClose(); }}
            style={{ background: 'rgba(var(--fg),0.08)', border: '1px solid rgba(var(--fg),0.12)',
              borderRadius: 10, width: 30, height: 30, cursor: 'pointer',
              color: 'rgba(var(--fg),0.6)', fontSize: 15,
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ overflowY: 'auto', flex: 1, padding: '14px 16px 28px' }}>

          {/* ── PRAYERS — one grouped card, compact rows ── */}
          <div style={{ ...SECTION_LABEL, marginTop: 2 }}>{A('الصلوات', 'Prayers')}</div>
          <div style={GROUP_CARD}>
            {REMINDER_PRAYERS.map((key, i) => {
              const on = prayerOn(key);
              return (
                <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid rgba(var(--fg),0.06)' }}>
                  <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>{PRAYER_ICONS[key]}</span>
                  <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>
                      {PRAYER_LABELS[key][lang === 'ar' ? 'ar' : 'en']}
                    </span>
                    <span style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12 }}>
                      {PRAYER_LABELS[key][lang === 'ar' ? 'en' : 'ar']}
                    </span>
                  </div>
                  <Toggle on={on} onChange={() => setPrayerOn(key, !on)} />
                </div>
              );
            })}
          </div>

          {/* ── ADHAN SOUND — Silent + tones in one grouped card ── */}
          <div style={SECTION_LABEL}>{A('صوت الأذان', 'Adhan Sound')}</div>
          <div style={{ ...GROUP_CARD, padding: '0 14px' }}>
            {/* Silent — a toggle: ON = no sound, OFF = the selected adhan plays */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px',
              borderBottom: '1px solid rgba(var(--fg),0.05)' }}>
              <span style={{ fontSize: 18, flexShrink: 0, color: isSilent ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)' }}>🔕</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'rgb(var(--fg))', fontWeight: isSilent ? 800 : 700, fontSize: 14 }}>{A('صامت', 'Silent')}</div>
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>
                  {A('إشعار بدون صوت أذان', 'Notification with no adhan sound')}
                </div>
              </div>
              <Toggle on={isSilent} onChange={toggleSilent} />
            </div>
            {ADHAN_TONES.map((t) => (
              <SoundRow
                key={t.id} id={t.id} icon="🔊"
                name={t.name} sub={`${t.flag} ${t.country}`}
                selected={!isSilent && currentTone === t.id}
                playing={previewId === t.id} canPlay={true}
                onSelect={() => selectTone(t.id)} onPlay={() => playPreview(t.id)} lang={lang}
              />
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            🌙 {A('الفجر يستخدم أذان الفجر الخاص (مع التثويب) دائماً.',
              'Fajr always uses its dedicated Fajr adhan (with Tathwīb).')}
          </div>

          {/* ── ADHAN VOLUME ── */}
          <div style={SECTION_LABEL}>{A('مستوى صوت الأذان', 'Adhan Volume')}</div>
          <div style={{ ...GROUP_CARD, padding: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ fontSize: 18, flexShrink: 0 }}>🔊</span>
              <input
                type="range" min={0} max={100} step={5} value={adhanVolume}
                onChange={(e) => setAdhanVol(Number((e.target as HTMLInputElement).value))}
                style={{ flex: 1, accentColor: GREEN, cursor: 'pointer' }}
              />
              <span style={{ width: 40, textAlign: 'right', color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 13 }}>{adhanVolume}%</span>
            </div>
            <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, marginTop: 8 }}>
              {A('لإيقاف الأذان: اضغط أي زر جانبي (الصوت أو التشغيل)، أو زر «إيقاف».',
                'To silence the adhan, press any side button (volume or power) or tap Stop.')}
            </div>
          </div>

          {/* ── PRE-ADHAN REMINDER ── */}
          <div style={SECTION_LABEL}>{A('تذكير قبل الأذان', 'Pre-adhan reminder')}</div>
          <div style={{ ...GROUP_CARD, display: 'flex', gap: 8, padding: 10 }}>
            {[{ n: 0, l: A('إيقاف', 'Off') }, { n: 5, l: '5 min' }, { n: 10, l: '10 min' }, { n: 15, l: '15 min' }].map((o) => {
              const sel = preAdhanMins === o.n;
              return (
                <button key={o.n} onClick={() => setPreAdhan(o.n)}
                  style={{ flex: 1, padding: '9px 0', borderRadius: 10, cursor: 'pointer',
                    border: `1px solid ${sel ? GREEN : 'rgba(var(--fg),0.1)'}`,
                    background: sel ? `rgba(var(--acc),0.13)` : 'transparent', color: sel ? 'rgb(var(--fg))' : 'rgba(var(--fg),.6)',
                    fontWeight: 800, fontSize: 12 }}>
                  {o.l}
                </button>
              );
            })}
          </div>

          {/* ── VIBRATE — single compact row ── */}
          <div style={SECTION_LABEL}>{A('الاهتزاز', 'Vibration')}</div>
          <div style={{ ...GROUP_CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px' }}>
            <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>📳</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>{A('اهتزاز الإشعار', 'Vibrate on adhan')}</div>
            </div>
            <Toggle on={vibrate} onChange={() => setVibrate(!vibrate)} />
          </div>
          <div style={{ ...GROUP_CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px', marginTop: 8 }}>
            <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>🔕</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>{A('احترام الوضع الصامت', 'Follow silent mode')}</div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.42)', lineHeight: 1.4, marginTop: 2 }}>
                {A('لا يُشغَّل الأذان إذا كان الهاتف صامتاً أو على الاهتزاز أو «عدم الإزعاج».',
                  'Skip the adhan when the phone is on silent, vibrate or Do Not Disturb.')}
              </div>
            </div>
            <Toggle on={followSilent} onChange={() => setFollowSilent(!followSilent)} />
          </div>

          {/* ── NIGHT / RAMADAN ALARMS ── */}
          <div style={SECTION_LABEL}>{A('تنبيهات الليل ورمضان', 'Night & Ramadan alarms')}</div>
          <div style={GROUP_CARD}>
            {([
              { key: 'suhoor' as const, icon: '🌙', en: 'Suhoor ends (Imsak)', ar: 'نهاية السحور (الإمساك)' },
              { key: 'iftar' as const, icon: '🌇', en: 'Iftar time', ar: 'وقت الإفطار' },
              { key: 'tahajjud' as const, icon: '🤲', en: 'Tahajjud (last third of night)', ar: 'التهجد (الثلث الأخير)' },
            ]).map((row, i) => {
              const on = extra[row.key] === true;
              return (
                <div key={row.key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 14px',
                  borderTop: i === 0 ? 'none' : '1px solid rgba(var(--fg),0.06)' }}>
                  <span style={{ fontSize: 18, flexShrink: 0, width: 22, textAlign: 'center' }}>{row.icon}</span>
                  <div style={{ flex: 1, minWidth: 0, color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13.5 }}>
                    {A(row.ar, row.en)}
                  </div>
                  <Toggle on={on} onChange={() => setExtra(row.key, !on)} />
                </div>
              );
            })}
          </div>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            {A('تنبيهات منبّهة (تهتز وترن حتى تُغلقها) محسوبة من مواقيتك.',
              'Full wake alarms (ring until dismissed), computed from your prayer times.')}
          </div>

          {/* ── TEST — fire the adhan now through the real native path ── */}
          <div style={SECTION_LABEL}>{A('اختبار', 'Test')}</div>
          <button
            onClick={() => {
              stopPreview();
              testAdhanNow(muslim, 5);
              setTestMsg(A('يُشغّل الأذان خلال ثوانٍ…', 'Playing the adhan in a few seconds…'));
              setTimeout(() => setTestMsg(''), 6000);
            }}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: `rgba(var(--acc),0.09)`, border: `1px solid rgba(var(--acc),0.33)`, borderRadius: 14,
              padding: '13px 14px', cursor: 'pointer', color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 14 }}>
            🔔 {A('تشغيل الأذان الآن (تجربة)', 'Test adhan now')}
          </button>
          <div style={{ fontSize: 12, color: testMsg ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)',
            lineHeight: 1.5, margin: '8px 4px 0', minHeight: 14 }}>
            {testMsg || A('يُشغّل الأذان خلال ~5 ثوانٍ عبر نفس مسار وقت الصلاة — دون انتظار.',
              'Plays the adhan in ~5s via the exact prayer-time path — no waiting.')}
          </div>

          {/* ── RELIABILITY — OEM battery / autostart that block alarms ── */}
          <div style={SECTION_LABEL}>{A('موثوقية الأذان', 'Adhan Reliability')}</div>
          {health && (
            <div style={{ ...GROUP_CARD, padding: '10px 14px', marginBottom: 8 }}>
              {[
                { ok: health.notif, en: 'Notifications allowed', ar: 'الإشعارات مسموحة' },
                { ok: health.battery, en: 'Battery not restricted', ar: 'لا قيود على البطارية' },
              ].map((h) => (
                <div key={h.en} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                  <span style={{ fontSize: 14, color: h.ok ? 'rgb(var(--acc2))' : 'rgb(var(--gold))' }}>{h.ok ? '✓' : '⚠'}</span>
                  <span style={{ flex: 1, fontSize: 12.5, color: h.ok ? 'rgba(var(--fg),0.85)' : 'rgb(var(--gold))', fontWeight: 600 }}>{A(h.ar, h.en)}</span>
                </div>
              ))}
            </div>
          )}
          <button
            onClick={openReliability}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
              background: 'rgb(var(--card))', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 14,
              padding: '12px 14px', cursor: 'pointer', color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 13 }}>
            ⚙️ {A('إصلاح إعدادات الخلفية', 'Fix background settings')}
          </button>
          <div style={{ fontSize: 12, color: 'rgba(var(--fg),0.6)', lineHeight: 1.5, margin: '8px 4px 0' }}>
            {A('إذا لم يُشغّل الأذان أحياناً: اسمح بالتشغيل التلقائي وأوقف تقييد البطارية لهذا التطبيق.',
              "If the adhan sometimes doesn't play: allow Autostart and remove battery restrictions for this app.")}
          </div>

        </div>
      </div>
    </div>
  );
};

interface SoundRowProps {
  id: string; icon: string; name: string; sub: string;
  selected: boolean; playing: boolean; canPlay: boolean;
  onSelect: () => void; onPlay: () => void; lang: 'en' | 'ar';
}

const SoundRow: React.FC<SoundRowProps> = ({ icon, name, sub, selected, playing, canPlay, onSelect, onPlay }) => (
  <div
    onClick={onSelect}
    style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 4px',
      borderBottom: '1px solid rgba(var(--fg),0.05)', cursor: 'pointer' }}>
    {/* Speaker icon */}
    <span style={{ fontSize: 18, flexShrink: 0, color: selected ? 'rgb(var(--acc2))' : 'rgba(var(--fg),.6)' }}>
      {icon}
    </span>

    {/* Name + sub */}
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ color: selected ? 'rgb(var(--fg))' : 'rgba(var(--fg),0.85)', fontWeight: selected ? 800 : 600, fontSize: 14 }}>
        {name}
      </div>
      <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, marginTop: 2 }}>{sub}</div>
    </div>

    {/* Selected checkmark */}
    {selected && (
      <span style={{ color: 'rgb(var(--acc2))', fontWeight: 900, fontSize: 17, flexShrink: 0 }}>✓</span>
    )}

    {/* Play button */}
    {canPlay && (
      <button
        onClick={(e) => { e.stopPropagation(); onPlay(); }}
        style={{ width: 30, height: 30, borderRadius: '50%', background: playing ? GREEN : 'rgba(var(--fg),0.10)',
          border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontSize: 12, color: playing ? '#fff' : 'rgb(var(--fg))', flexShrink: 0 }}>
        {playing ? '■' : '▶'}
      </button>
    )}
  </div>
);

// ── City search sheet — set location without GPS (online geocoding; prayer
//    times still compute fully offline once coordinates are saved). ──────────
const CitySearchSheet: React.FC<{
  lang: 'en' | 'ar';
  onPick: (lat: number, lng: number, tz?: string, place?: string) => void;
  onUseGps: () => Promise<boolean>;
  onClose: () => void;
}> = ({ lang, onPick, onUseGps, onClose }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsErr, setGpsErr] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const useGps = async () => {
    if (gpsBusy) return;
    setGpsBusy(true); setGpsErr('');
    try {
      const ok = await onUseGps();
      if (ok) onClose();                       // coords saved — close the sheet
      else setGpsErr(A('تعذّر تحديد الموقع. فعّل GPS أو ابحث عن مدينتك.', 'Couldn’t get your location. Turn on GPS or search your city.'));
    } catch {
      setGpsErr(A('تعذّر تحديد الموقع. فعّل GPS أو ابحث عن مدينتك.', 'Couldn’t get your location. Turn on GPS or search your city.'));
    } finally { setGpsBusy(false); }
  };

  const search = async (text: string) => {
    if (text.trim().length < 2) { setResults([]); setErr(''); return; }
    setBusy(true); setErr('');
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text.trim())}&count=10&language=${lang === 'ar' ? 'ar' : 'en'}&format=json`;
      const r = await fetch(url);
      const j = await r.json();
      const list = Array.isArray(j.results) ? j.results : [];
      setResults(list);
      if (!list.length) setErr(A('لا توجد نتائج', 'No matches'));
    } catch {
      setErr(A('يحتاج البحث إلى اتصال بالإنترنت', 'Search needs an internet connection'));
      setResults([]);
    } finally { setBusy(false); }
  };

  const onChange = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => search(v), 450);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column',
      justifyContent: 'center', padding: safePad(16), background: 'rgba(0,0,0,0.65)' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ background: 'rgb(var(--panel))', borderRadius: 20, maxHeight: '82vh',
        width: '100%', maxWidth: 560, marginInline: 'auto',
        display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ width: 36, height: 4, borderRadius: 9999, background: 'rgba(var(--fg),0.15)', margin: '12px auto 0' }} />
        <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid rgba(var(--fg),0.08)' }}>
          <span style={{ fontSize: 18, marginRight: 8 }}>📍</span>
          <span style={{ color: 'rgb(var(--fg))', fontWeight: 900, fontSize: 16, flex: 1 }}>{A('ابحث عن موقعك', 'Search your location')}</span>
          <button onClick={onClose}
            style={{ background: 'rgba(var(--fg),0.08)', border: '1px solid rgba(var(--fg),0.12)', borderRadius: 10,
              width: 30, height: 30, cursor: 'pointer', color: 'rgba(var(--fg),0.6)', fontSize: 15,
              display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
        </div>
        <div style={{ padding: '12px 16px' }}>
          <input autoFocus value={q} onChange={(e) => onChange((e.target as HTMLInputElement).value)}
            placeholder={A('ابحث عن مدينتك…', 'Search your city…')}
            style={{ width: '100%', boxSizing: 'border-box', background: 'rgb(var(--panel))', border: '1px solid rgba(var(--fg),0.12)',
              borderRadius: 12, padding: '12px 14px', color: 'rgb(var(--fg))', fontSize: 14, outline: 'none' }} />
          <button onClick={useGps} disabled={gpsBusy}
            style={{ marginTop: 8, width: '100%', background: `rgba(var(--acc),0.09)`, border: `1px solid rgba(var(--acc),0.33)`, borderRadius: 12,
              padding: '10px', color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 13, cursor: gpsBusy ? 'default' : 'pointer',
              opacity: gpsBusy ? 0.65 : 1 }}>
            {gpsBusy ? `📡 ${A('جارٍ تحديد الموقع…', 'Locating…')}` : `📡 ${A('استخدم GPS بدلاً من ذلك', 'Use GPS instead')}`}
          </button>
          {gpsErr && <div style={{ color: 'rgb(var(--bad))', fontSize: 12, textAlign: 'center', padding: '8px 4px 0' }}>{gpsErr}</div>}
        </div>
        <div style={{ overflowY: 'auto', flex: 1, padding: '0 16px 24px' }}>
          {busy && <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, textAlign: 'center', padding: 12 }}>…</div>}
          {err && !busy && <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12, textAlign: 'center', padding: 12 }}>{err}</div>}
          {results.map((r, i) => (
            <button key={i} onClick={() => onPick(r.latitude, r.longitude, r.timezone, [r.name, r.country].filter(Boolean).join(', '))}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 4px',
                borderBottom: '1px solid rgba(var(--fg),0.05)', background: 'transparent', border: 'none',
                cursor: 'pointer', textAlign: 'left' }}>
              <span style={{ fontSize: 16, flexShrink: 0 }}>🏙️</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ color: 'rgb(var(--fg))', fontWeight: 700, fontSize: 14 }}>{r.name}</div>
                <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 12 }}>{[r.admin1, r.country].filter(Boolean).join(', ')}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
