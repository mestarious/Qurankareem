// Set the location: search a city, or use the phone's GPS. Calls onDone once saved.
import React, { useEffect, useState } from 'react';
import type { AppState } from '../types';
import { getCurrentCoords, LocationError } from './location';
import { withNewCoords } from './prayer';
import { CitySearch } from './CitySearch';
import { syncPrayerReminders } from './reminders';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import AppBlocker from '../plugins/AzanNative';

const GREEN = 'rgb(var(--acc))';
const RED = '#DC2626';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  /** Called once a location has been saved (so a modal opener can close). */
  onDone?: () => void;
}

export const LocationGateView: React.FC<Props> = ({ state, onChangeState, lang, onDone }) => {
  const m = state.muslim || {};
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [locOn, setLocOn] = useState(false);
  const [permOk, setPermOk] = useState(false);

  const refreshLocStatus = async () => {
    try {
      const s = await Geolocation.checkPermissions();
      setPermOk(s.location === 'granted' || (s as any).coarseLocation === 'granted');
    } catch { /* ignore */ }
    if (Capacitor.isNativePlatform()) {
      try { const { enabled } = await AppBlocker.isLocationEnabled(); setLocOn(!!enabled); } catch { /* ignore */ }
    }
  };
  useEffect(() => {
    refreshLocStatus();
    const onVis = () => { if (document.visibilityState === 'visible') refreshLocStatus(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (lat: number, lng: number, tz?: string, place?: string) => {
    const next = withNewCoords(m, lat, lng, tz, place);
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
    onDone?.();
  };

  const refreshLocation = async () => {
    setBusy(true); setErr(null);
    try {
      const c = await getCurrentCoords();
      save(c.lat, c.lng);
    } catch (e: any) {
      const reason = e instanceof LocationError ? e.reason : 'unknown';
      const msg = reason === 'denied'
        ? (lang === 'ar'
            ? 'تم رفض إذن الموقع. فعّله من إعدادات الهاتف > التطبيقات > Quran & Azan > الأذونات، أو ابحث عن مدينتك.'
            : 'Location permission was denied. Enable it in Settings > Apps > Quran & Azan > Permissions, or search your city.')
        : reason === 'unavailable'
        ? (lang === 'ar'
            ? 'تأكد أن خدمة الموقع (GPS) مفعّلة، ثم انتقل للخارج أو قرب نافذة وأعد المحاولة، أو ابحث عن مدينتك.'
            : 'Enable device Location (GPS) and step outdoors or near a window, then retry. Or search your city.')
        : reason === 'timeout'
        ? (lang === 'ar'
            ? 'انتهت مهلة تحديد الموقع. انتقل إلى مكان مفتوح وأعد المحاولة، أو ابحث عن مدينتك.'
            : 'Timed out getting a fix. Move to an open area and retry, or search your city.')
        : (lang === 'ar'
            ? 'تعذّر تحديد الموقع — فعّل إذن الموقع في إعدادات الجهاز أو ابحث عن مدينتك.'
            : 'Could not get location. Grant location permission in device Settings, or search your city.');
      setErr(msg);
    } finally {
      setBusy(false);
      refreshLocStatus();
    }
  };

  return (
    <div style={{ padding: '16px 20px 24px', textAlign: 'center' }}>
      <h3 style={{ color: 'rgb(var(--fg))', fontWeight: 800, fontSize: 20, margin: 0 }}>
        {lang === 'ar' ? 'أين أنت؟' : 'Where are you?'}
      </h3>
      <p style={{ color: 'rgba(var(--fg),0.6)', fontSize: 13, lineHeight: 1.6, margin: '8px 0 14px' }}>
        {lang === 'ar'
          ? 'نحتاج موقعك مرة واحدة لحساب المواقيت بدقة — يعمل بلا إنترنت بعد ذلك.'
          : 'We need your location once to compute accurate times. It then works fully offline.'}
      </p>
      <CitySearch lang={lang} onPick={save} />
      <div style={{ color: 'rgba(var(--fg),0.6)', fontSize: 13, margin: '16px 0 12px' }}>
        {lang === 'ar' ? 'أو استخدم موقع الهاتف' : 'or use your phone’s location'}
      </div>

      {/* STEP 1 — turn on the phone's Location (GPS) master switch. */}
      <button onClick={() => AppBlocker.openLocationSettings().catch(() => {})}
        style={{ display: 'block', width: 260, maxWidth: '86%', margin: '0 auto', background: locOn ? GREEN : RED,
          color: '#fff', fontWeight: 800, border: 'none', borderRadius: 14, padding: '13px 26px', fontSize: 15, cursor: 'pointer' }}>
        {locOn
          ? (lang === 'ar' ? '✓ الموقع مُفعّل' : '✓ Location is On')
          : (lang === 'ar' ? '📍 تشغيل الموقع (GPS)' : '📍 Turn on Location')}
      </button>

      {/* STEP 2 — grant the app's location permission + fetch a GPS fix. */}
      <button onClick={refreshLocation} disabled={busy}
        style={{ display: 'block', width: 260, maxWidth: '86%', margin: '12px auto 0',
          background: permOk ? GREEN : RED, color: '#fff', fontWeight: 800, border: 'none',
          borderRadius: 14, padding: '13px 26px', fontSize: 15, cursor: 'pointer', opacity: busy ? .6 : 1 }}>
        {busy
          ? (lang === 'ar' ? '...جارٍ' : 'Locating…')
          : permOk
            ? (lang === 'ar' ? '✓ تحديد موقعي' : '✓ Use my location')
            : (lang === 'ar' ? 'تحديد موقعي' : 'Use my location')}
      </button>

      {err && <p style={{ color: 'rgb(var(--bad))', fontSize: 12, marginTop: 12, lineHeight: 1.5 }}>{err}</p>}

      {/* App-permission shortcut — only relevant once a grant was blocked */}
      {err && Capacitor.isNativePlatform() && (
        <div style={{ marginTop: 10 }}>
          <button onClick={() => AppBlocker.openAppSettings().catch(() => {})}
            style={{ background: 'rgba(var(--fg),.06)', color: 'rgb(var(--fg))', fontWeight: 800,
              border: '1px solid rgba(var(--fg),.15)', borderRadius: 12, padding: '10px 16px', fontSize: 13, cursor: 'pointer' }}>
            {lang === 'ar' ? '⚙️ إذن التطبيق' : '⚙️ App permission'}
          </button>
        </div>
      )}

    </div>
  );
};
