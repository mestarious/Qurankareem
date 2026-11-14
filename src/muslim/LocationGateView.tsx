// The location-permission overlay (the "Prayer Times — Turn on Location /
// Use my location / Enter coordinates manually" screen). Self-contained so it
// can be opened as a full-screen modal from the Profile hero's GPS button.
// When a location is set it calls onDone so the opener can close itself.
import React, { useEffect, useState } from 'react';
import type { AppState } from '../types';
import { getCurrentCoords, LocationError } from './location';
import { withNewCoords } from './prayer';
import { syncPrayerReminders } from './reminders';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import AppBlocker from '../plugins/AzanNative';

const GREEN = '#059B52';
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
  const [showManual, setShowManual] = useState(false);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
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

  const refreshLocation = async () => {
    setBusy(true); setErr(null);
    try {
      if (Capacitor.isNativePlatform()) {
        try { await Geolocation.requestPermissions({ permissions: ['location'] }); } catch { /* dialog may be unavailable */ }
      }
      const c = await getCurrentCoords();
      const next = withNewCoords(m, c.lat, c.lng);
      onChangeState({ muslim: next });
      syncPrayerReminders(next, lang).catch(() => {});
      onDone?.();
    } catch (e: any) {
      const reason = e instanceof LocationError ? e.reason : 'unknown';
      const msg = reason === 'denied'
        ? (lang === 'ar'
            ? 'تم رفض إذن الموقع. فعّله من إعدادات الهاتف > التطبيقات > Quran & Azan > الأذونات، أو أدخل الإحداثيات يدوياً.'
            : 'Location permission was denied. Enable it in Settings > Apps > Quran & Azan > Permissions, or enter coordinates manually.')
        : reason === 'unavailable'
        ? (lang === 'ar'
            ? 'تأكد أن خدمة الموقع (GPS) مفعّلة في هاتفك ثم أعد المحاولة، أو أدخل الإحداثيات يدوياً.'
            : 'Turn on device Location (GPS) and retry, or enter coordinates manually.')
        : reason === 'timeout'
        ? (lang === 'ar'
            ? 'انتهت مهلة تحديد الموقع. انتقل إلى مكان مفتوح وأعد المحاولة، أو أدخل الإحداثيات يدوياً.'
            : 'Timed out getting a fix. Move to an open area and retry, or enter coordinates manually.')
        : (lang === 'ar'
            ? 'تعذّر تحديد الموقع — فعّل إذن الموقع في إعدادات الجهاز أو أدخل الإحداثيات يدوياً.'
            : 'Could not get location. Grant location permission in device Settings, or enter coordinates manually.');
      setErr(msg);
    } finally {
      setBusy(false);
      refreshLocStatus();
    }
  };

  const applyManual = () => {
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setErr(lang === 'ar' ? 'إحداثيات غير صالحة' : 'Invalid coordinates');
      return;
    }
    const next = withNewCoords(m, lat, lng);
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
    setShowManual(false);
    setErr(null);
    onDone?.();
  };

  return (
    <div style={{ padding: '32px 24px', textAlign: 'center' }}>
      <div style={{ fontSize: 46, marginBottom: 14 }}>🕌</div>
      <h3 style={{ color: '#fff', fontWeight: 800, fontSize: 20, margin: 0 }}>
        {lang === 'ar' ? 'مواقيت الصلاة' : 'Prayer Times'}
      </h3>
      <p style={{ color: 'rgba(255,255,255,.55)', fontSize: 13, lineHeight: 1.6, margin: '10px 0 22px' }}>
        {lang === 'ar'
          ? 'نحتاج موقعك مرة واحدة لحساب المواقيت بدقة — يعمل بلا إنترنت بعد ذلك.'
          : 'We need your location once to compute accurate times. It then works fully offline.'}
      </p>
      <p style={{ color: '#34d399', fontSize: 12, fontWeight: 700, lineHeight: 1.5, maxWidth: 320, margin: '-14px auto 22px' }}>
        {lang === 'ar'
          ? '🔒 مرة واحدة فقط — فعّل الموقع، احصل على مواقيتك، ثم يمكنك إيقاف الموقع مجدداً.'
          : '🔒 Just once — turn Location on, get your times, then you can turn it off again right after.'}
      </p>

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

      {err && <p style={{ color: '#f87171', fontSize: 12, marginTop: 12, lineHeight: 1.5 }}>{err}</p>}

      {/* App-permission shortcut — only relevant once a grant was blocked */}
      {err && Capacitor.isNativePlatform() && (
        <div style={{ marginTop: 10 }}>
          <button onClick={() => AppBlocker.openAppSettings().catch(() => {})}
            style={{ background: 'rgba(255,255,255,.06)', color: '#fff', fontWeight: 800,
              border: '1px solid rgba(255,255,255,.15)', borderRadius: 12, padding: '10px 16px', fontSize: 13, cursor: 'pointer' }}>
            {lang === 'ar' ? '⚙️ إذن التطبيق' : '⚙️ App permission'}
          </button>
        </div>
      )}

      {/* Manual coordinates fallback */}
      {!showManual ? (
        <button onClick={() => setShowManual(true)}
          style={{ marginTop: 16, background: 'transparent', color: 'rgba(255,255,255,.5)', border: '1px solid rgba(255,255,255,.15)',
            borderRadius: 12, padding: '10px 20px', fontSize: 13, cursor: 'pointer' }}>
          {lang === 'ar' ? 'إدخال الإحداثيات يدوياً' : 'Enter coordinates manually'}
        </button>
      ) : (
        <div style={{ marginTop: 16, background: 'rgba(255,255,255,.04)', border: '1px solid rgba(255,255,255,.1)',
          borderRadius: 16, padding: 16, textAlign: 'left', maxWidth: 340, marginInline: 'auto' }}>
          <div style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, fontWeight: 700, marginBottom: 10 }}>
            {lang === 'ar' ? 'أدخل خط العرض وخط الطول' : 'Enter Latitude & Longitude'}
          </div>
          <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, marginBottom: 10, lineHeight: 1.5 }}>
            {lang === 'ar' ? 'مثال — مكة المكرمة: 21.3891 , 39.8579' : 'Example — Mecca: 21.3891, 39.8579'}
          </div>
          <input value={manualLat} onChange={e => setManualLat(e.target.value)}
            placeholder={lang === 'ar' ? 'خط العرض (مثال: 21.3891)' : 'Latitude (e.g. 21.3891)'}
            type="number" inputMode="decimal"
            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,.06)', color: '#fff',
              border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, padding: '10px 12px', fontSize: 14, marginBottom: 8 }} />
          <input value={manualLng} onChange={e => setManualLng(e.target.value)}
            placeholder={lang === 'ar' ? 'خط الطول (مثال: 39.8579)' : 'Longitude (e.g. 39.8579)'}
            type="number" inputMode="decimal"
            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,.06)', color: '#fff',
              border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, padding: '10px 12px', fontSize: 14, marginBottom: 12 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={() => setShowManual(false)}
              style={{ flex: 1, padding: '10px', background: 'transparent', color: 'rgba(255,255,255,.5)',
                border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, fontSize: 13, cursor: 'pointer' }}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button onClick={applyManual}
              style={{ flex: 2, padding: '10px', background: GREEN, color: '#fff', fontWeight: 800,
                border: 'none', borderRadius: 10, fontSize: 13, cursor: 'pointer' }}>
              {lang === 'ar' ? 'تطبيق' : 'Apply'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
