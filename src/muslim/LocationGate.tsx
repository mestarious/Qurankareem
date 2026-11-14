// Location permission gate — shown when entering the Muslim tab before a
// location has ever been set. It proactively requests location, and if that
// fails gives one-tap shortcuts to the exact settings screens plus a manual
// coordinate entry that always works.
import React, { useState } from 'react';
import type { AppState } from '../types';
import { Capacitor } from '@capacitor/core';
import { getCurrentCoords, LocationError } from './location';
import { syncPrayerReminders } from './reminders';
import AppBlocker from '../plugins/AzanNative';

const GREEN = '#059B52';

interface Props {
  state: AppState;
  onChangeState: (u: Partial<AppState>) => void;
  lang: 'en' | 'ar';
  onSkip: () => void;
}

export const LocationGate: React.FC<Props> = ({ state, onChangeState, lang, onSkip }) => {
  const A = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const m = state.muslim || {};
  const native = Capacitor.isNativePlatform();

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [diag, setDiag] = useState<string | null>(null);
  const [showManual, setShowManual] = useState(false);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');

  const save = (coords: { lat: number; lng: number }) => {
    const next = { ...m, coords: { lat: coords.lat, lng: coords.lng, ts: Date.now() } };
    onChangeState({ muslim: next });
    syncPrayerReminders(next, lang).catch(() => {});
  };

  const allow = async () => {
    setBusy(true); setErr(null); setDiag(null);
    try {
      const c = await getCurrentCoords();
      save(c);
    } catch (e: any) {
      setDiag(e instanceof LocationError ? e.details : String(e?.message || e));
      const reason = e instanceof LocationError ? e.reason : 'unknown';
      setErr(
        reason === 'denied'
          ? A('تم رفض إذن الموقع. اضغط «إذن التطبيق» لتفعيله.', 'Permission denied. Tap "App permission" to enable it.')
          : A('تعذّر الحصول على الموقع. شغّل الـ GPS ثم أعد المحاولة، أو أدخل الإحداثيات يدوياً.',
              'Could not get a location fix. Turn on GPS and retry, or enter coordinates manually.'),
      );
    } finally {
      setBusy(false);
    }
  };

  const applyManual = () => {
    const la = parseFloat(lat), ln = parseFloat(lng);
    if (isNaN(la) || isNaN(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
      setErr(A('إحداثيات غير صالحة', 'Invalid coordinates')); return;
    }
    save({ lat: la, lng: ln });
  };

  const fixBtn = (label: string, onClick: () => void, primary?: boolean): React.ReactNode => (
    <button onClick={onClick}
      style={{
        background: primary ? GREEN : 'rgba(255,255,255,.06)', color: '#fff', fontWeight: 800,
        border: primary ? 'none' : '1px solid rgba(255,255,255,.15)', borderRadius: 12,
        padding: '10px 16px', fontSize: 13, cursor: 'pointer',
      }}>
      {label}
    </button>
  );

  return (
    <div style={{ height: '100%', overflowY: 'auto', boxSizing: 'border-box',
      padding: '32px 22px 40px', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>

      <div style={{ width: 92, height: 92, borderRadius: 26, background: `${GREEN}18`, border: `2px solid ${GREEN}40`,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 46, marginTop: 8 }}>
        📍
      </div>

      <h2 style={{ color: '#fff', fontWeight: 900, fontSize: 22, margin: '18px 0 8px' }}>
        {A('تفعيل الموقع', 'Enable Location')}
      </h2>
      <p style={{ color: 'rgba(255,255,255,.55)', fontSize: 13.5, lineHeight: 1.6, maxWidth: 320, margin: '0 0 24px' }}>
        {A('يحتاج Quran & Azan موقعك مرة واحدة لحساب مواقيت الصلاة واتجاه القبلة بدقة — ثم يعمل بدون إنترنت.',
           'Quran & Azan needs your location once for accurate prayer times and Qibla direction — then it works fully offline.')}
      </p>
      <p style={{ color: '#34d399', fontSize: 12, fontWeight: 700, lineHeight: 1.5, maxWidth: 320, margin: '-16px 0 22px' }}>
        {A('🔒 مرة واحدة فقط — يمكنك إيقاف الموقع بعدها مباشرة.',
           '🔒 Needed just once — you can turn Location off again right after.')}
      </p>

      <button onClick={allow} disabled={busy}
        style={{ width: '100%', maxWidth: 340, background: GREEN, color: '#fff', fontWeight: 900, border: 'none',
          borderRadius: 16, padding: '15px 0', fontSize: 16, cursor: 'pointer', opacity: busy ? .6 : 1,
          boxShadow: `0 8px 24px ${GREEN}40` }}>
        {busy ? A('...جارٍ تحديد الموقع', 'Locating…') : A('السماح بالوصول للموقع', 'Allow Location Access')}
      </button>

      {err && <p style={{ color: '#f87171', fontSize: 12.5, marginTop: 14, lineHeight: 1.5, maxWidth: 340 }}>{err}</p>}

      {/* Diagnostics — screenshot this if location fails so the cause is visible */}
      {diag && (
        <pre style={{ marginTop: 10, maxWidth: 340, width: '100%', textAlign: 'left', whiteSpace: 'pre-wrap',
          wordBreak: 'break-word', background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.12)',
          borderRadius: 10, padding: '10px 12px', color: 'rgba(255,255,255,.75)', fontSize: 12, lineHeight: 1.5,
          fontFamily: 'monospace' }}>
          {diag}
        </pre>
      )}

      {/* One-tap shortcuts into the exact settings screens */}
      {native && (
        <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'center', flexWrap: 'wrap' }}>
          {fixBtn(A('📍 تشغيل الموقع (GPS)', '📍 Turn on Location'), () => AppBlocker.openLocationSettings().catch(() => {}), true)}
          {fixBtn(A('⚙️ إذن التطبيق', '⚙️ App permission'), () => AppBlocker.openAppSettings().catch(() => {}))}
        </div>
      )}

      {/* Manual coordinate entry — always works */}
      {!showManual ? (
        <button onClick={() => setShowManual(true)}
          style={{ marginTop: 18, background: 'transparent', color: 'rgba(255,255,255,.55)',
            border: '1px solid rgba(255,255,255,.15)', borderRadius: 12, padding: '10px 20px', fontSize: 13, cursor: 'pointer' }}>
          {A('إدخال الإحداثيات يدوياً', 'Enter coordinates manually')}
        </button>
      ) : (
        <div style={{ marginTop: 18, width: '100%', maxWidth: 340, background: 'rgba(255,255,255,.04)',
          border: '1px solid rgba(255,255,255,.1)', borderRadius: 16, padding: 16, textAlign: 'left' }}>
          <div style={{ color: 'rgba(255,255,255,.4)', fontSize: 12, marginBottom: 10, lineHeight: 1.5 }}>
            {A('مثال — مكة: 21.3891 , 39.8579', 'Example — Mecca: 21.3891, 39.8579')}
          </div>
          <input value={lat} onChange={(e) => setLat(e.target.value)} type="number" inputMode="decimal"
            placeholder={A('خط العرض', 'Latitude')}
            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,.06)', color: '#fff',
              border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, padding: '10px 12px', fontSize: 14, marginBottom: 8 }} />
          <input value={lng} onChange={(e) => setLng(e.target.value)} type="number" inputMode="decimal"
            placeholder={A('خط الطول', 'Longitude')}
            style={{ width: '100%', boxSizing: 'border-box', background: 'rgba(255,255,255,.06)', color: '#fff',
              border: '1px solid rgba(255,255,255,.12)', borderRadius: 10, padding: '10px 12px', fontSize: 14, marginBottom: 12 }} />
          <button onClick={applyManual}
            style={{ width: '100%', padding: '11px', background: GREEN, color: '#fff', fontWeight: 800,
              border: 'none', borderRadius: 10, fontSize: 14, cursor: 'pointer' }}>
            {A('تطبيق', 'Apply')}
          </button>
        </div>
      )}

      <button onClick={onSkip}
        style={{ marginTop: 22, background: 'none', border: 'none', color: 'rgba(255,255,255,.35)',
          fontWeight: 700, fontSize: 13, cursor: 'pointer', padding: 8 }}>
        {A('المتابعة بدون موقع', 'Continue without location')}
      </button>
    </div>
  );
};
